import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sanitizePlainText } from "@/services/quality/security-sanitizer";

export const SURVEY_GROUPS = [
  "EXPERTISE",
  "METHODOLOGY",
  "CLARITY",
  "INTERACTION",
  "ORGANIZATION",
  "ASSESSMENT",
] as const;

export const QUESTION_TYPES = ["LIKERT_5", "SINGLE_CHOICE", "MULTIPLE_CHOICE", "FREE_TEXT"] as const;

export const createSurveyFormSchema = z.object({
  name: z.string().trim().min(2).max(200),
  source_document: z.string().trim().max(255).nullable().optional(),
  is_official: z.boolean().default(false),
  is_synthetic: z.boolean().default(false),
  questions: z
    .array(
      z.object({
        code: z.string().trim().min(1).max(48),
        group_code: z.enum(SURVEY_GROUPS),
        prompt: z.string().trim().min(3).max(1000),
        question_type: z.enum(QUESTION_TYPES),
        options: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
        is_required: z.boolean().default(true),
      })
    )
    .min(1)
    .max(50),
});

export const createSurveyCampaignSchema = z.object({
  semester_id: z.string().uuid(),
  course_section_id: z.string().uuid(),
  lecturer_id: z.string().uuid(),
  form_version_id: z.string().uuid(),
  name: z.string().trim().min(2).max(200),
  min_responses_to_publish: z.number().int().min(1).max(500).default(5),
  open_at: z.string().datetime(),
  close_at: z.string().datetime(),
  retention_days: z.number().int().min(30).max(36500).default(1825),
  is_synthetic: z.boolean().default(false),
});

export const eligibilityImportSchema = z.object({
  student_codes: z.array(z.string().trim().min(3).max(64)).min(1).max(500),
});

export const submitSurveySchema = z.object({
  token: z.string().trim().min(16).max(256),
  answers: z
    .array(
      z.object({
        question_id: z.string().uuid(),
        likert_value: z.number().int().min(1).max(5).nullable().optional(),
        choice_values: z.array(z.string().trim().min(1).max(200)).max(20).nullable().optional(),
        text_value: z.string().max(2000).nullable().optional(),
      })
    )
    .min(1)
    .max(50),
});

export interface QuestionAnalyticsSummary {
  question_id: string;
  code: string;
  group_code: string;
  prompt: string;
  question_type: string;
  response_count: number;
  average_likert: number | null;
  likert_distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
  choice_counts: Record<string, number>;
}

export interface GroupAnalyticsSummary {
  group_code: string;
  average_likert: number | null;
  response_count: number;
}

/**
 * Recomputes anonymized SurveyAggregate for a campaign with strict small-sample suppression.
 */
export async function recomputeSurveyAggregate(
  campaignId: string,
  db: Pick<typeof prisma, "surveyCampaign" | "surveyParticipationEligibility" | "surveyResponse" | "surveyAggregate"> = prisma
) {
  const campaign = await db.surveyCampaign.findUnique({
    where: { id: campaignId },
    include: {
      formVersion: {
        include: { questions: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });
  if (!campaign) return null;

  const [eligibleCount, responses] = await Promise.all([
    db.surveyParticipationEligibility.count({
      where: { campaignId, status: { in: ["ELIGIBLE", "SUBMITTED"] } },
    }),
    db.surveyResponse.findMany({
      where: { campaignId, isValid: true },
      include: { answers: true },
    }),
  ]);

  const validCount = responses.length;
  const publishState =
    validCount >= campaign.minResponsesToPublish ? "PUBLISHED" : "WITHHELD_SMALL_SAMPLE";
  const responseRate =
    eligibleCount > 0 ? Math.round((validCount / eligibleCount) * 10000) / 100 : 0;

  const questionSummaries: QuestionAnalyticsSummary[] = [];
  const groupAcc = new Map<string, { sum: number; count: number }>();

  for (const q of campaign.formVersion.questions) {
    const dist: Record<"1" | "2" | "3" | "4" | "5", number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    const choiceCounts: Record<string, number> = {};
    let likertSum = 0;
    let likertCount = 0;
    let qRespCount = 0;

    for (const r of responses) {
      const ans = r.answers.find((a) => a.questionId === q.id);
      if (!ans) continue;
      qRespCount += 1;

      if (q.questionType === "LIKERT_5" && ans.likertValue !== null && ans.likertValue >= 1 && ans.likertValue <= 5) {
        const key = String(ans.likertValue) as "1" | "2" | "3" | "4" | "5";
        dist[key] += 1;
        likertSum += ans.likertValue;
        likertCount += 1;

        const g = groupAcc.get(q.groupCode) ?? { sum: 0, count: 0 };
        g.sum += ans.likertValue;
        g.count += 1;
        groupAcc.set(q.groupCode, g);
      }

      if ((q.questionType === "SINGLE_CHOICE" || q.questionType === "MULTIPLE_CHOICE") && Array.isArray(ans.choiceValuesJson)) {
        for (const c of ans.choiceValuesJson) {
          const k = String(c);
          choiceCounts[k] = (choiceCounts[k] ?? 0) + 1;
        }
      }
    }

    questionSummaries.push({
      question_id: q.id,
      code: q.code,
      group_code: q.groupCode,
      prompt: q.prompt,
      question_type: q.questionType,
      response_count: qRespCount,
      average_likert: likertCount > 0 ? Math.round((likertSum / likertCount) * 100) / 100 : null,
      likert_distribution: dist,
      choice_counts: choiceCounts,
    });
  }

  const groupSummaries: GroupAnalyticsSummary[] = Array.from(groupAcc.entries()).map(
    ([group_code, acc]) => ({
      group_code,
      average_likert: acc.count > 0 ? Math.round((acc.sum / acc.count) * 100) / 100 : null,
      response_count: acc.count,
    })
  );

  const summaryPayload = {
    response_rate_percent: responseRate,
    min_responses_to_publish: campaign.minResponsesToPublish,
    groups: groupSummaries,
    questions: questionSummaries,
  };

  return db.surveyAggregate.upsert({
    where: { campaignId },
    update: {
      validResponseCount: validCount,
      eligibleCount,
      publishState,
      summaryJson: summaryPayload as unknown as Prisma.InputJsonValue,
      computedAt: new Date(),
    },
    create: {
      campaignId,
      semesterId: campaign.semesterId,
      lecturerId: campaign.lecturerId,
      validResponseCount: validCount,
      eligibleCount,
      publishState,
      summaryJson: summaryPayload as unknown as Prisma.InputJsonValue,
    },
  });
}

export function sanitizeAnswerText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = sanitizePlainText(raw, 2000);
  return cleaned.length > 0 ? cleaned : null;
}
