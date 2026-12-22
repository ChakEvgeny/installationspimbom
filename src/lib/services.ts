import { getDictionary } from "@/dictionaries";

// Russian names of ticked trades and jobs, for Telegram cards and the bot.
export function serviceNames(trades: string[] | null, services: string[] | null): string {
  const ru = getDictionary("ru");
  const title = (trade: string) =>
    trade === "plumbing" ? ru.services.plumbing.title : trade === "electrics" ? ru.services.electrics.title : ru.form.other;
  const job = (key: string) => {
    const [trade, j] = key.split(":");
    if (j === "other") return ru.form.other;
    const items = (trade === "plumbing" ? ru.services.plumbing.items : ru.services.electrics.items) as Record<string, { title: string }>;
    return items[j]?.title ?? j;
  };
  return (trades ?? [])
    .map((t) => {
      const jobs = (services ?? []).filter((s) => s.startsWith(`${t}:`)).map(job);
      return jobs.length ? `${title(t)}: ${jobs.join("; ")}` : title(t);
    })
    .join(" · ");
}
