import type { Level } from "../lib/status";

// one line-icon set for the whole site (24 x 24, drawn with the text colour)
const PATHS = {
  rivers: "M2 7c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 12.5c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 18c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2",
  history: "M3 3v18h18M7 15l4-4 3 3 6-7",
  safety: "M12 3 4 6v6c0 4.6 3.4 8 8 9 4.6-1 8-4.4 8-9V6l-8-3ZM8.5 12l2.5 2.5 4.5-5",
  about: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.01",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v6M12 7.5v.01",
  collapse: "M15 6l-6 6 6 6",
  flood: "M2 16c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 20.5c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M12 3v8M8.5 7.5 12 11l3.5-3.5",
  pin: "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  refresh: "M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4",
  question: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.3M12 16.5v.01",
  sun: "M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z",
  arrow: "M9 6l6 6-6 6",
} as const;

// solid menu icons, drawn after the designs supplied (filled, even-odd)
const SOLID: Record<string, string> = {
  "nav-home":
    "M12 2.4c.5 0 1 .17 1.4.5l6.9 5.75c.8.66 1.2 1.3 1.2 2.2V18.6A2.9 2.9 0 0 1 18.6 21.5H5.4A2.9 2.9 0 0 1 2.5 18.6v-7.75c0-.9.4-1.54 1.2-2.2L10.6 2.9c.4-.33.9-.5 1.4-.5ZM12 5.7 5.6 11v7.3c0 .5.35.85.85.85h10.3l1.65 1.2V11L12 5.7Z",
  "nav-history":
    "M4.6 12h3.6c.6 0 1 .4 1 1v7c0 .6-.4 1-1 1H4.6c-.6 0-1-.4-1-1v-7c0-.6.4-1 1-1ZM10.7 8h3.6c.6 0 1 .4 1 1v11c0 .6-.4 1-1 1h-3.6c-.6 0-1-.4-1-1V9c0-.6.4-1 1-1ZM16.8 3.5h3.6c.6 0 1 .4 1 1V20c0 .6-.4 1-1 1h-3.6c-.6 0-1-.4-1-1V4.5c0-.6.4-1 1-1Z",
  "nav-safety":
    "M11.1 3.3v9.6H4.2c-.55-1.2-.9-2.6-.9-4.1V5.9c0-.5.4-.85.9-.9 2.2-.2 4.3-.8 6.3-1.9.25-.13.6.03.6.2ZM12.9 3.3v9.6h6.9c.55-1.2.9-2.6.9-4.1V5.9c0-.5-.4-.85-.9-.9-2.2-.2-4.3-.8-6.3-1.9-.25-.13-.6.03-.6.2ZM5.1 14.6h6v6.3c0 .3-.3.5-.6.3-2.2-1.4-4.1-3.6-5.4-6.6ZM18.9 14.6h-6v6.3c0 .3.3.5.6.3 2.2-1.4 4.1-3.6 5.4-6.6Z",
  "nav-about":
    "M12 2.3a9.7 9.7 0 1 1 0 19.4 9.7 9.7 0 0 1 0-19.4Zm0 1.9a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6ZM12 6.1a1.65 1.65 0 1 1 0 3.3 1.65 1.65 0 0 1 0-3.3ZM10 11.4c.5-.6 1.2-1 2-1h.3c.6 0 1.1.5 1.1 1.1v4.9c0 .6.5.8.95.4l.45-.4c-.1 1.5-1.3 2.8-2.9 2.8-.95 0-1.6-.7-1.6-1.6v-5.2c-.2.05-.4.2-.6.35l.3-1.35Z",
};

// the tick: a solid scalloped badge with the tick cut out of it (512 x 512)
const BADGE =
  "M233 36Q256 18 279 36L317 68 366 64Q397 62 405 94L415 140 456 164Q484 181 473 211L454 256 473 301Q484 331 456 348L415 372 405 418Q397 450 366 448L317 444 279 476Q256 494 233 476L195 444 146 448Q115 450 107 418L97 372 56 348Q28 331 39 301L58 256 39 211Q28 181 56 164L97 140 107 94Q115 62 146 64L195 68ZM181.4 251.7 233 288 328.4 190.5A16.3 16.3 0 0 1 351.6 213.5L245.6 320.5A16.3 16.3 0 0 1 224.6 322.3L162.6 278.3A16.3 16.3 0 0 1 181.4 251.7Z";

// the globe beside the language choice, solid with the grid lines cut out (512 x 512)
const GLOBE =
  "M164 139C183 56 218 0 256 0s73 56 92 139ZM164 373c19 83 54 139 92 139s73-56 92-139ZM159 169h194c9 56 9 118 0 174H159c-9-56-9-118 0-174ZM15 169h113c-7 56-7 118 0 174H15a256 256 0 0 1 0-174ZM497 169H384c7 56 7 118 0 174h113a256 256 0 0 0 0-174ZM28 139A256 256 0 0 1 187 10c-24 30-42 74-53 129ZM484 139A256 256 0 0 0 325 10c24 30 42 74 53 129ZM28 373a256 256 0 0 0 159 129c-24-30-42-74-53-129ZM484 373a256 256 0 0 1-159 129c24-30 42-74 53-129Z";

// rain clouds, for past and forecast rain (512 x 512)
const RAIN =
  "M100 256H96a96 96 0 0 1 0-192q13 0 26 3.5A112 112 0 0 1 308 38q-46 16-76 58A128 128 0 0 0 100 256ZM224 320a96 96 0 0 1 0-192q13 0 25 3.5A112 112 0 0 1 463 166 80 80 0 0 1 432 320ZM100.7 356.7l16-16a16 16 0 0 1 22.6 22.6l-16 16a16 16 0 0 1-22.6-22.6ZM148.7 404.7l48-48a16 16 0 0 1 22.6 22.6l-48 48a16 16 0 0 1-22.6-22.6ZM164.7 484.7l128-128a16 16 0 0 1 22.6 22.6l-128 128a16 16 0 0 1-22.6-22.6ZM340.7 404.7l48-48a16 16 0 0 1 22.6 22.6l-48 48a16 16 0 0 1-22.6-22.6ZM304 448a16 16 0 1 1 0 32 16 16 0 0 1 0-32Z";
const SOLID_512: Record<string, string> = { check: BADGE, globe: GLOBE, rain: RAIN };

// detailed line drawings: the phone, the Stay safe steps and the About steps (512 x 512, each with its own line width)
const LINE_512: Record<string, { d: string; width: number }> = {
  box: { width: 34, d: "M32 160H480V384a80 80 0 0 1-80 80H112a80 80 0 0 1-80-80ZM32 160 71 82A63 63 0 0 1 127 48H385a63 63 0 0 1 56 34L480 160M256 48V160M368 384V288M336 320l32-32 32 32" },
  home: { width: 34, d: "M71 287H48A33 33 0 0 1 25 232L234 23a32 32 0 0 1 45 0L488 232a32 32 0 0 1-23 55H443V456a40 40 0 0 1-40 40H321V375a40 40 0 0 0-40-40H233a40 40 0 0 0-40 40V496H111a40 40 0 0 1-40-40Z" },
  phone: { width: 36, d: "M144 211 186 169Q207 143 186 114L127 55Q98 33 70 55L28 97C-5 135 25 250 130 365 240 480 350 510 400 490Q415 483 425 470L456 439Q477 412 456 384L397 325Q368 304 339 325L297 367C240 345 165 270 144 211ZM283 14C395 32 480 118 497 228M279 107C345 118 393 166 404 232" },
  gauge: { width: 22, d: "M24 69C72 69 96 125 126 212 160 325 186 437 256 437H488M100 134c14 10 16 31 32 31c22 0 22-33 44-33s22 33 45 33c22 0 22-33 44-33s22 33 45 33c22 0 22-33 44-33s22 33 45 33c22 0 22-33 44-33s22 33 45 33M132 213c22 0 22-33 44-33s22 33 45 33c22 0 22-33 44-33s22 33 45 33c22 0 22-33 44-33s22 33 45 33c22 0 22-33 44-33s22 33 45 33M352 317V253M320 285l32-32 32 32" },
  satellite: { width: 22, d: "M425 14 491 80 376 196 309 130ZM347 92l67 66M386 53l67 66M130 309 197 376 81 492 14 425ZM92 347l67 67M53 386l67 67M333 172l-25 25M201 308l-29 29M150 252 267 369 369 267 256 153ZM150 252C132 225 138 207 152 193L195 150C215 132 238 138 256 153M349 247 247 349M148 190 123 165 165 123 190 148M347 300l14 14M302 345l16 16M340 450 450 340C415 305 370 310 343 337S305 415 340 450ZM395 395l8 8M437 403a34 34 0 0 1-34 34M470 403a67 67 0 0 1-67 67M503 403a100 100 0 0 1-100 100" },
  model: { width: 18, d: "M169 59a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM298 59a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM399 123a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM65 123a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM162 163a34 34 0 1 0 68 0 34 34 0 1 0-68 0ZM281 150a31 31 0 1 0 62 0 31 31 0 1 0-62 0ZM9 222a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM81 241a26 26 0 1 0 52 0 26 26 0 1 0-52 0ZM165 260a25 25 0 1 0 50 0 25 25 0 1 0-50 0ZM257 260a38 38 0 1 0 76 0 38 38 0 1 0-76 0ZM374 217a19 19 0 1 0 38 0 19 19 0 1 0-38 0ZM470 220a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM35 317a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM112 336a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM214 360a25 25 0 1 0 50 0 25 25 0 1 0-50 0ZM356 320a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM447 311a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM305 401a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM133 452a16 16 0 1 0 32 0 16 16 0 1 0-32 0ZM201 59L298 59M171 67L95 115M187 75L192 129M314 75L313 119M328 68L401 114M400 127L342 142M424 136L477 207M96 128L164 152M73 137L33 208M230 159L281 153M170 185L127 224M220 187L268 233M336 170L378 205M41 226L82 235M29 237L47 302M132 247L166 254M113 266L125 320M215 260L257 260M174 279L138 324M330 245L376 225M325 283L359 310M276 293L251 338M412 218L470 219M404 232L453 298M482 236L467 295M67 321L112 332M144 339L215 355M131 352L146 436M222 378L160 441M261 371L307 394M330 387L363 334M388 318L447 313" },
};

export type IconName = keyof typeof PATHS | "check" | "alert" | "globe" | "rain" | "gauge" | "phone" | "box" | "home" | "satellite" | "model";

export function Icon({ name, className }: { name: IconName | string; className?: string }) {
  if (SOLID_512[name])
    return (
      <svg viewBox="0 0 512 512" className={`icon icon-solid${className ? ` ${className}` : ""}`} aria-hidden focusable="false">
        <path d={SOLID_512[name]} fillRule="evenodd" />
      </svg>
    );
  if (LINE_512[name])
    return (
      <svg viewBox="-8 -8 528 528" className={`icon${className ? ` ${className}` : ""}`} style={{ strokeWidth: LINE_512[name].width }} aria-hidden focusable="false">
        <path d={LINE_512[name].d} />
      </svg>
    );
  // the warning mark: a yellow disc with a white exclamation mark
  if (name === "alert")
    return (
      <svg viewBox="32 32 448 448" className={`icon icon-solid icon-alert${className ? ` ${className}` : ""}`} aria-hidden focusable="false">
        <circle cx="256" cy="256" r="213.5" />
        <path d="M256 149a21.3 21.3 0 0 1 21.3 21.3v107a21.3 21.3 0 0 1-42.6 0v-107A21.3 21.3 0 0 1 256 149ZM256 320a21.3 21.3 0 1 1 0 42.6 21.3 21.3 0 0 1 0-42.6Z" />
      </svg>
    );
  if (SOLID[name])
    return (
      <svg viewBox="0 0 24 24" className={`icon icon-solid${className ? ` ${className}` : ""}`} aria-hidden focusable="false">
        <path d={SOLID[name]} fillRule="evenodd" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={`icon${className ? ` ${className}` : ""}`} aria-hidden focusable="false">
      <path d={PATHS[name as keyof typeof PATHS]} />
    </svg>
  );
}

// only a warning or a flood gets an icon; a normal river is just the word
export const StatusIcon = ({ level, className }: { level: Level; className?: string }) =>
  level === "normal" ? null : <Icon name={level === "flooding" ? "flood" : "alert"} className={className} />;

// banner for notices and alerts: an icon, title and text
export function Alert({
  tone,
  title,
  children,
  icon,
  role,
}: {
  tone: "info" | "success" | "warning" | "critical";
  title: React.ReactNode;
  children?: React.ReactNode;
  icon?: IconName;
  role?: "alert" | "status";
}) {
  const fallback: Record<typeof tone, IconName> = { info: "info", success: "check", warning: "alert", critical: "alert" };
  return (
    <div className={`alert alert-${tone}`} role={role}>
      <span className="alert-icon"><Icon name={icon ?? fallback[tone]} /></span>
      <div className="alert-body">
        <p className="alert-title">{title}</p>
        {children && <div className="alert-text">{children}</div>}
      </div>
    </div>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={`wordmark${className ? ` ${className}` : ""}`}>
      <span className="wm-oya">Oya</span>
      <span className="wm-cast">Cast</span>
    </span>
  );
}
