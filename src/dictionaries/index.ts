import type { Locale } from "@/config/site";
import en, { type Dictionary } from "./en";
import ru from "./ru";
import pt from "./pt";

const dictionaries: Record<Locale, Dictionary> = { en, ru, pt };

export const getDictionary = (locale: Locale): Dictionary => dictionaries[locale];
export type { Dictionary };
