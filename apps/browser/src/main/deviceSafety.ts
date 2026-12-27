/**
 * What an assistant may see and press on a phone. A screen that asks for or
 * shows a secret, or confirms a payment, is never shared. Elsewhere, words like
 * "pay" or "Passcode" only keep the matching control in the user's hands.
 */
type Node = Record<string, unknown>;
type Rect = { x: number; y: number; width: number; height: number };

const secret = '(?:pin|passcode|password|pass code|otp|security code|code)';
const harmless =
  '(?:referral|invite|invitation|promo|promotion|coupon|discount|gift|voucher|post|postal|zip|area|country|qr|bar|source)';
const privateText = [
  // Instructions to enter a secret. Custom PIN pads have no secure field.
  new RegExp(
    `\\b(?:re-?enter|enter|confirm|create|choose|set|type|input)\\b(?!.{0,30}\\b${harmless}[ -]?code)[\\w'’ -]{0,30}\\b${secret}\\b`,
    'i',
  ),
  /\b(?:verification|authentication|authenticator|2fa|one.time|login|sign.in) (?:code|password|passcode|pin)\b/i,
  // A code someone else sent, for example in a notification.
  /\b(?:code|otp|pin|passcode)\b\W*(?:is|:)?\W*\d[\d -]{2,8}\d\b/i,
  /\b\d[\d -]{2,8}\d is your\b/i,
  /\b(?:recovery|secret|seed|backup) phrase\b|\bprivate key\b/i,
  /^\W*(?:face|touch) id\W*$|\b(?:use|with) (?:face|touch) id to\b/i,
  // The last step of a payment.
  /\bconfirm(?:ing)? (?:[\w'’]+ ){0,3}(?:payment|purchase|transfer|withdrawal|payout)\b/i,
  /\b(?:slide|swipe|hold|double.click|press) to (?:pay|send|confirm|transfer|approve|buy)\b/i,
];
// A heading such as "Password" or "Security code" names what is asked for.
const secretTitle = new RegExp(
  `^\\W*(?:your )?(?!${harmless}\\b)(?:\\w+ )?${secret}\\W*$`,
  'i',
);
// "Transaction PIN" and "Change password" are also ordinary menu rows.
const menuRow = /^\W*(?:transaction|change|reset|forgot|manage|app|login)\b/i;
const credentialField = new RegExp(
  `\\b${secret}\\b|\\bcvv\\b|\\bcvc\\b|card number|expiry|\\bmm ?/ ?yy|\\b(?:bvn|nin|ssn)\\b|phrase|private key`,
  'i',
);
const harmlessCode = new RegExp(`\\b${harmless}[ -]?code\\b`, 'i');
const amount =
  /(?:[₦$€£¥]|\b(?:ngn|usd|eur|gbp|usdt|usdc|btc|eth)\b)\s?\d|\d\s?(?:ngn|usd|usdt|usdc|btc|eth)\b/i;
const money =
  /\b(?:pay|payment|wallet|balance|transfer|withdraw\w*|checkout|purchase|escrow|refund|payout|fee)\b/i;

const alwaysManual =
  /^(?:(?:add|fund|approve|accept|agree|review|confirm|continue|proceed|submit|save|create)\b.{0,16}\b(?:and|&|to|with)\s+)?(?:pay|buy|purchase|transfer|withdraw|cash ?out|check ?out|place (?:\w+ )?(?:order|bid|trade)|release|refund|authori[sz]e|approve|donate|fund|top.?up|deposit|subscribe|unlock|sign ?in|log ?in|send (?:money|funds|cash|payment|now|from|gift|crypto|[₦$€£¥\d]))\b/i;
const manualNearMoney =
  /^(?:send(?! (?:an? |the )?(?:message|link|invite|invitation|feedback|reminder|photo|file)\b)|confirm|submit|proceed|accept|complete|finish|fund|swap|sell|convert|exchange|trade|bid)\b/i;
// A list row such as "Purchase, ₦500.00, Not paid" opens a record.
const record =
  /,\s*[^,]*\d[\d,.]*[^,]*,\s*(?:not paid|unpaid|paid|pending|completed|failed|expired|refunded|cancelled|canceled|released|active|inactive)\W*$/i;
const actionId =
  /\b(?:pay|buy|purchase|transfer|withdraw|checkout|release|refund|authori[sz]e|approve|sign ?in|log ?in|unlock)\b/i;

const press = /button|link|cell|switch|menuitem|tabitem|touchable|pressable/i;
// UIKit exposes multiline editors as TextView. Android uses TextView
// for ordinary labels, so require explicit editability there.
export function editableControl(n: Node, platform?: string) {
  if (typeof n.editable === 'boolean') return n.editable;
  return /edittext|textfield|textbox|input|searchfield|textarea/i.test(kind(n)) ||
    (platform === 'ios' && /textview/i.test(kind(n)));
}
const kind = (n: Node) => [n.role, n.type].filter(Boolean).join(' ');
const spoken = (n: Node) =>
  [n.label, n.text, n.contentDescription, n.placeholder]
    .filter((text) => typeof text === 'string' && text)
    .map(String);
const words = (value: unknown) =>
  String(value ?? '')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[-_./:]+/g, ' ');

export function privateScreen(nodes: Node[], platform?: string) {
  let digits = 0;
  let secretNamed = false;
  for (const n of nodes) {
    if (
      n.password ||
      n.secure ||
      n.isSecure ||
      n.isPassword ||
      n.secureTextEntry ||
      /secure/i.test(kind(n))
    )
      return true;
    const texts = spoken(n);
    const own = [...texts, words(n.identifier)].join(' ');
    // Android's non-editable TextView is ordinary text.
    if (editableControl(n, platform)) {
      if (credentialField.test(own) && !harmlessCode.test(own)) return true;
    }
    for (const text of texts) {
      if (
        privateText.some((rule) => rule.test(text)) ||
        (secretTitle.test(text) && !menuRow.test(text))
      )
        return true;
      if (press.test(kind(n)) && /^\W*pay\b/i.test(text) && amount.test(text))
        return true;
    }
    if (texts.some((text) => /^\d$/.test(text.trim()))) digits++;
    if (/\b(?:pin|passcode|password|otp|code|unlock)\b/i.test(own))
      secretNamed = true;
  }
  // A keypad next to any mention of a code is where one is entered.
  return digits >= 9 && secretNamed;
}

const box = (value: unknown) => {
  const r = value as Rect | undefined;
  return r && [r.x, r.y, r.width, r.height].every(Number.isFinite)
    ? r
    : undefined;
};

/** Controls that move money or sign in. Readable, but only the user presses. */
export function manualControls(nodes: Node[]) {
  const careful = nodes.some((n) =>
    spoken(n).some((text) => money.test(text) || amount.test(text)),
  );
  const manualText = (text: string) => {
    const plain = text.replace(/^[^\p{L}\p{N}₦$€£¥]+/u, '');
    if (record.test(plain) && amount.test(plain)) return false;
    return alwaysManual.test(plain) || (careful && manualNearMoney.test(plain));
  };
  const named = nodes.filter((n) => spoken(n).some(manualText));
  const result = new Set(named);
  for (const n of nodes) {
    if (!press.test(kind(n))) continue;
    if (actionId.test(words(n.identifier))) result.add(n);
    // A button can hold its words in a separate text element.
    const outer = box(n.rect);
    if (!outer) continue;
    for (const inner of named) {
      const r = box(inner.rect);
      if (!r || outer.height > Math.max(90, r.height * 3)) continue;
      const x = r.x + r.width / 2,
        y = r.y + r.height / 2;
      if (
        x >= outer.x &&
        x <= outer.x + outer.width &&
        y >= outer.y &&
        y <= outer.y + outer.height
      )
        result.add(n);
    }
  }
  return result;
}
