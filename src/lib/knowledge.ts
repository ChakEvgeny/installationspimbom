import { site } from "@/config/site";
import { getDictionary } from "@/dictionaries";

// What the auto-reply bot knows about the business. Built from the same texts as the site,
// so a text changed on the site changes the bot too.
export function businessKnowledge(): string {
  const ru = getDictionary("ru");
  const list = (items: Record<string, { title: string; text: string }>) =>
    Object.values(items)
      .map((s) => `- ${s.title}: ${s.text}`)
      .join("\n");
  return `
КОМПАНИЯ: ${site.name} (${site.url}). Сантехника и электрика на дому по всей материковой Португалии (18 округов, без островов): мелкий и срочный ремонт, подключение техники, а также проектирование и монтаж систем воды на новых объектах.
Говорим по-русски и по-английски; по-португальски отвечаем письменно.
Даём гарантию на свою работу: если то, что починили или подключили, снова потекло или перестало работать, приезжаем и исправляем бесплатно. Срок гарантии зависит от работы, его называет менеджер.

САНТЕХНИКА:
${list(ru.services.plumbing.items)}

ЭЛЕКТРИКА:
${list(ru.services.electrics.items)}

КАК РАБОТАЕМ:
${ru.how.steps.map((s, i) => `${i + 1}. ${s.title}: ${s.text}`).join("\n")}

ЦЕНЫ: прайса нет. Цена зависит от работы и дороги, точную сумму менеджер называет до выезда, после описания и фото. Сам суммы и вилки не называй.

ЧТО СОВЕТОВАТЬ В СРОЧНЫХ СЛУЧАЯХ (до приезда мастера):
${ru.aid.items.map((a) => `- ${a.title}: ${a.steps.join(" ")}`).join("\n")}

ЧАСТЫЕ ВОПРОСЫ:
${ru.faq.items.map((f) => `В: ${f.q}\nО: ${f.a}`).join("\n")}
`.trim();
}
