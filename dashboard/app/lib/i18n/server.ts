import { cookies } from "next/headers";
import { DICTS, LANG_COOKIE, isLang, type Lang } from "./index";

// the reader's language, from the cookie the switcher sets (English if none)
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "en";
}

export async function getT() {
  return DICTS[await getLang()];
}
