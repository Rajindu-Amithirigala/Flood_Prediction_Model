"use client";

import { createContext, useContext } from "react";
import { DICTS, type Dict, type Lang } from "../lib/i18n";

const LangContext = createContext<Lang>("en");

export default function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
export const useT = (): Dict => DICTS[useContext(LangContext)];
