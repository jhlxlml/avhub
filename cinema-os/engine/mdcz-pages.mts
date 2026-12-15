// SPDX-License-Identifier: GPL-3.0-only
// Adapted from ShotHeadman/mdcz e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be.
// Sources and modifications: ../docs/MDCZ-REUSE.md. Upstream layout retained.
import type {CheerioAPI} from 'cheerio';
type CheerioInput = Parameters<CheerioAPI>[0];
export function normalizeText(value: string | undefined | null): string {
  if (!value) return "";
  return value.trim().replace(/\s+/gu, " ");
}

export const uniqueStrings = (values: Array<string | undefined>): string[] => {
  const cleaned = values.map((value) => value?.trim() ?? "").filter((value) => value.length > 0);
  return Array.from(new Set(cleaned));
};



const toPaddedDate = (year: string, month: string, day: string): string => {
  const paddedMonth = month.padStart(2, "0");
  const paddedDay = day.padStart(2, "0");
  return `${year}-${paddedMonth}-${paddedDay}`;
};

export const extractText = (root: CheerioAPI, selector: string): string | undefined => {
  const el = root(selector).first().clone();
  el.find("script, style, noscript").remove();
  const value = normalizeText(el.text());
  return value.length > 0 ? value : undefined;
};

export const extractAttr = (root: CheerioAPI, selector: string, attribute: string): string | undefined => {
  const value = root(selector).first().attr(attribute);
  if (!value) {
    return undefined;
  }

  const normalized = normalizeText(value);
  return normalized.length > 0 ? normalized : undefined;
};

export const extractList = (root: CheerioAPI, selector: string): string[] => {
  const values = root(selector)
    .map((_, element) => normalizeText(root(element).text()))
    .get()
    .filter((value) => value.length > 0);

  return Array.from(new Set(values));
};

export const parseDate = (value: string | null | undefined): string | undefined => {
  if (!value) {
    return undefined;
  }

  const normalized = value
    .replace(/[年./]/gu, "-")
    .replace(/[月]/gu, "-")
    .replace(/[日号]/gu, "")
    .replace(/\s+/gu, "")
    .trim();

  if (normalized.length === 0) {
    return undefined;
  }

  const ymdWithSeparator = normalized.match(/(\d{4})-(\d{1,2})-(\d{1,2})/u);
  if (ymdWithSeparator) {
    return toPaddedDate(ymdWithSeparator[1], ymdWithSeparator[2], ymdWithSeparator[3]);
  }

  const ymdCompact = normalized.match(/(\d{4})(\d{2})(\d{2})/u);
  if (ymdCompact) {
    return toPaddedDate(ymdCompact[1], ymdCompact[2], ymdCompact[3]);
  }

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }

  const year = String(parsed.getUTCFullYear());
  const month = String(parsed.getUTCMonth() + 1);
  const day = String(parsed.getUTCDate());
  return toPaddedDate(year, month, day);
};

export const toAbsoluteUrl = (baseUrl: string, value: string | undefined): string | undefined => {
  if (!value) {
    return undefined;
  }

  if (value.startsWith("http")) {
    return value;
  }

  if (value.startsWith("//")) {
    return `https:${value}`;
  }

  return new URL(value, baseUrl).href;
};


const findLabeledParent = (
  $: CheerioAPI,
  labelSelector: string,
  labels: string[],
): { element: CheerioInput; text: string } | undefined => {
  const candidates = $(labelSelector)
    .toArray()
    .map((element: CheerioInput) => ({
      element,
      text: $(element).text().trim(),
    }));

  return candidates.find((entry) => labels.some((label) => entry.text.includes(label)));
};


export const extractParentTextByLabelSelector = (
  $: CheerioAPI,
  labelSelector: string,
  labels: string[],
): string | undefined => {
  const labeledParent = findLabeledParent($, labelSelector, labels);
  if (!labeledParent) {
    return undefined;
  }

  const clone = $(labeledParent.element).parent().clone();
  clone.find(labelSelector).remove();
  const text = normalizeText(clone.text());
  return text || undefined;
};

export const extractParentLinksByLabelSelector = ($: CheerioAPI, labelSelector: string, labels: string[]): string[] => {
  const labeledParent = findLabeledParent($, labelSelector, labels);
  if (!labeledParent) {
    return [];
  }

  return uniqueStrings(
    $(labeledParent.element)
      .parent()
      .find("a")
      .toArray()
      .map((element: CheerioInput) => normalizeText($(element).text()))
      .filter((value: string) => value.length > 0),
  );
};


const buildPosterUrl = (thumbUrl: string | undefined): string | undefined => {
  if (!thumbUrl) {
    return undefined;
  }

  if (thumbUrl.includes("/pics/")) {
    return thumbUrl.replace("/cover/", "/thumb/").replace("_b.jpg", ".jpg");
  }

  if (thumbUrl.includes("/imgs/")) {
    return thumbUrl.replace("/cover/", "/thumbs/").replace("_b.jpg", ".jpg");
  }

  return undefined;
};


export type JavbusPageClassification = "content" | "verification_required" | "login_wall" | "unknown";

// Specific markers observed on the age-confirmation interstitial and the
// region driving-quiz page; safe to match even when content markers coexist
// (the age modal can overlay a content page).
const JAVBUS_VERIFICATION_PATTERNS = [
  /Age Verification JavBus/iu,
  /id=["']ageVerify["']/iu,
  /你是否已經成年/iu,
  /你是否已经成年/iu,
  /(?:駕駛|驾驶)[\s\S]{0,80}(?:考試|考试|題|题|驗證|验证)/iu,
];

// Generic English wording; too loose to trust on a page that already shows
// film content, so only consulted after the content check fails.
const JAVBUS_GENERIC_VERIFICATION_PATTERNS = [
  /(?:region|country|area)[\s\S]{0,80}(?:verification|verify|question|quiz)/iu,
  /(?:verification|verify|question|quiz)[\s\S]{0,80}(?:region|country|area)/iu,
];

const JAVBUS_CONTENT_PATTERNS = [/class=["'][^"']*\bmovie-box\b/iu, /id=["']waterfall["']/iu, /class=["'][^"']*\bbigImage\b/iu];

const JAVBUS_LOGIN_PATTERNS = [/\blog[ _-]?in\b/iu, /\bsign[ _-]?in\b/iu, /登入/iu, /登录/iu];

export const classifyJavbusPage = (html: string): JavbusPageClassification => {
  if (JAVBUS_CONTENT_PATTERNS.some((pattern) => pattern.test(html))) {
    return "content";
  }

  if (JAVBUS_VERIFICATION_PATTERNS.some((pattern) => pattern.test(html))) {
    return "verification_required";
  }

  if (JAVBUS_GENERIC_VERIFICATION_PATTERNS.some((pattern) => pattern.test(html))) {
    return "verification_required";
  }

  const hasLoginKeyword = JAVBUS_LOGIN_PATTERNS.some((pattern) => pattern.test(html));
  const hasPasswordField = /type=["']password["']/iu.test(html);
  if (hasLoginKeyword && hasPasswordField) {
    return "login_wall";
  }

  return "unknown";
};

export function parseJavbusDetail($:CheerioAPI,detailUrl:string){
    const titleRaw = extractText($, "h3");
    if (!titleRaw) {
      return null;
    }

    const number = extractParentTextByLabelSelector($, "span.header", ["識別碼", "识别码", "ID"]) ?? "";
    const release =
      parseDate(extractParentTextByLabelSelector($, "span.header", ["發行日期", "发行日期", "Released"])) ?? undefined;

    const actors = $("div.star-name a")
      .map((_index: number, element: CheerioInput) => $(element).text().trim())
      .get()
      .filter((name: string) => name.length > 0);

    const actorPortraits: Record<string, string> = {};
    $("a.avatar-box").each((_index: number, element: CheerioInput) => {
      const img = $(element).find("img").first();
      const name = $(element).find("span").first().text().trim() || img.attr("title")?.trim() || "";
      const src = toAbsoluteUrl(detailUrl, img.attr("src"));
      if (name && src && !/nowprinting/i.test(src)) {
        actorPortraits[name] = src;
      }
    });

    const genres = $("span.genre label a[href*='/genre/']")
      .map((_index: number, element: CheerioInput) => $(element).text().trim())
      .get()
      .filter((name: string) => name.length > 0);

    const thumbUrl = $("a.bigImage").first().attr("href") ?? undefined;
    const thumbUrlAbsolute = toAbsoluteUrl(detailUrl, thumbUrl);
    const posterUrl = buildPosterUrl(thumbUrlAbsolute);

    const studio = $("a[href*='/studio/']").first().text().trim() || undefined;
    const publisherText = $("a[href*='/label/']").first().text().trim();
    // AVHub: do not infer a missing publisher from the studio.
    const publisher = publisherText.length > 0 ? publisherText : undefined;
    const director = $("a[href*='/director/']").first().text().trim() || undefined;
    const series = $("a[href*='/series/']").first().text().trim() || undefined;

    const sceneImageUrls = $("#sample-waterfall a")
      .toArray()
      .map((element: CheerioInput) => $(element).attr("href"))
      .filter((href: string | undefined): href is string => typeof href === "string" && href.length > 0)
      .map((href: string) => toAbsoluteUrl(detailUrl, href))
      .filter((href): href is string => Boolean(href));

    const title = titleRaw.replace(number, "").trim();

    return {
      title,
      number,
      actors,
      actorPortraits,
      genres,
      studio,
      director,
      publisher,
      series,
      plot: undefined,
      release_date: release,
      rating: undefined,
      thumb_url: thumbUrlAbsolute,
      poster_url: posterUrl,
      fanart_url: undefined,
      scene_images: sceneImageUrls,
      trailer_url: undefined,
      website: "javbus",
    };
}
export function parseJavdbDetail($:CheerioAPI,detailUrl:string){
    const title = extractText($, "h2.title.is-4 strong.current-title");
    if (!title) {
      return null;
    }

    const number = extractAttr($, "a.button.is-white.copy-to-clipboard", "data-clipboard-text")?.trim() ?? "";

    // JavDB marks only actresses; unmarked links in the actor row are male performers.
    const actresses = uniqueStrings(
      $("a.actor-female")
        .toArray()
        .map((element: CheerioInput) => normalizeText($(element).text())),
    );
    // AVHub: preserve all credited performers rather than discarding male links.
    const actors = uniqueStrings([...extractParentLinksByLabelSelector($, "strong", ["演員:"]), ...actresses]);

    const genres = extractParentLinksByLabelSelector($, "strong", ["類別:"]);

    const studio = extractParentTextByLabelSelector($, "strong", ["片商:"]);
    const publisher = extractParentTextByLabelSelector($, "strong", ["發行:"]);
    const series = extractParentTextByLabelSelector($, "strong", ["系列:"]);
    const director = extractParentTextByLabelSelector($, "strong", ["導演:"]);
    const release = parseDate(extractParentTextByLabelSelector($, "strong", ["日期:"])) ?? undefined;

    const thumbUrl = extractAttr($, "img.video-cover", "src");
    const thumbUrlAbsolute = toAbsoluteUrl(detailUrl, thumbUrl);
    const posterUrl = thumbUrlAbsolute?.replace("/covers/", "/thumbs/");

    const trailerUrl = extractAttr($, "video#preview-video source", "src") ?? undefined;
    const trailerUrlAbsolute = toAbsoluteUrl(detailUrl, trailerUrl);

    const sceneImageUrls = $("div.tile-images.preview-images a.tile-item")
      .toArray()
      .map((element: CheerioInput) => $(element).attr("href"))
      .filter((href: string | undefined): href is string => typeof href === "string" && href.length > 0)
      .map((href: string) => toAbsoluteUrl(detailUrl, href))
      .filter((href): href is string => Boolean(href));

    const ratingText = extractParentTextByLabelSelector($, "strong", ["評分:"]);
    let ratingValue: number | undefined;
    if (ratingText) {
      const match = ratingText.match(/([\d.]+)/u);
      if (match) {
        const parsed = Number.parseFloat(match[1]);
        if (Number.isFinite(parsed)) {
          ratingValue = parsed;
        }
      }
    }

    return {
      title,
      number,
      actors,
      genres,
      studio,
      director,
      publisher,
      series,
      plot: undefined,
      release_date: release,
      rating: ratingValue,
      thumb_url: thumbUrlAbsolute,
      poster_url: posterUrl,
      fanart_url: undefined,
      scene_images: sceneImageUrls,
      trailer_url: trailerUrlAbsolute,
      website: "javdb",
    };
}
