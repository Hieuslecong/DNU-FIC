"use client";

import { useEffect, useState } from "react";

type Snapshot = {
  sourceAt: string;
  syncedAt: string;
  students: {code: string; name: string}[];
};

export default function EssoftPage() {
  const [data, setData] = useState<Snapshot | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/essoft", {cache:"no-store", signal:controller.signal})
      .then(response => response.ok ? response.json() : null)
      .then(setData).catch(() => setData(null));
    return () => controller.abort();
  }, []);
  return <main className="mx-auto max-w-3xl p-6">
    <h1 className="text-2xl font-semibold">ESSoft · HTTT 18 - 01</h1>
    {data ? <>
      <p className="my-4">{data.students.length} sinh viên · Dữ liệu lúc {new Date(data.sourceAt).toLocaleString("vi-VN")}
        {" · "}Đồng bộ lúc {new Date(data.syncedAt).toLocaleString("vi-VN")}</p>
      <table className="w-full text-left">
        <thead><tr><th>Mã sinh viên</th><th>Họ tên</th></tr></thead>
        <tbody>{data.students.map(s => <tr className="border-t" key={s.code}>
          <td className="py-2">{s.code}</td><td>{s.name}</td>
        </tr>)}</tbody>
      </table>
    </> : <p>{data === undefined ? "Đang tải…" : "Không có dữ liệu hoặc bạn chưa được cấp quyền."}</p>}
  </main>;
}
