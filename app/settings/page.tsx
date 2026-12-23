import { SettingsForm } from "@/components/SettingsForm";

export default function SettingsPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Settings</h1>
      <p className="text-sm">Ranking weights can be changed here. Scores remain evidence ranks, not winning probabilities.</p>
      <SettingsForm />
    </div>
  );
}
