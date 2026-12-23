"use client";

import { useEffect, useState } from "react";
import type { AccuracyRecord } from "@/lib/types";

export function AccuracyTable() {
  const [records, setRecords] = useState<AccuracyRecord[]>([]);

  useEffect(() => {
    void fetch("/api/accuracy")
      .then((response) => response.json())
      .then((payload: { records: AccuracyRecord[] }) => setRecords(payload.records ?? []));
  }, []);

  if (!records.length) return <p className="text-sm">No completed races have been scored yet.</p>;

  return (
    <div className="table-wrap panel">
      <table className="data">
        <thead>
          <tr>
            <th>Date</th>
            <th>Country</th>
            <th>Course</th>
            <th>Race</th>
            <th>Distance</th>
            <th>Class</th>
            <th>Predicted</th>
            <th>Winner</th>
            <th>Hit</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.id}>
              <td>{record.date}</td>
              <td>{record.country}</td>
              <td>{record.courseName}</td>
              <td>{record.raceNumber}</td>
              <td>{record.distance}</td>
              <td>{record.raceClass}</td>
              <td>{record.predictedFirst}</td>
              <td>{record.actualWinner}</td>
              <td className={record.firstHit ? "tone-favourable" : "tone-unfavourable"}>{record.firstHit ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
