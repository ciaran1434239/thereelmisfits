// Laboratory-only policy; no change to the production engine.
// The explicit wording is deliberately narrow; do not reject emphatic
// recommendations merely because the reviewer names their target audience.
export function weakConditionalRecommendation(evidence: string | null) {
  const text = evidence ?? "";
  const qualified =
    /\b(?:if (?:it|this|that) interests you|if (?:you(?:'re| are) interested|you feel like it|you want to))\b/i.test(
      text,
    );
  const middling =
    /\b(?:serviceable|passable|adequate|mediocre|just fine|nothing special)\b/i.test(
      text,
    );
  const emphatic =
    /\b(?:must[- ](?:watch|see)|highly recommend|definitely (?:recommend|worth)|strongly recommend|bare recommendation|i (?:still )?recommend)\b/i.test(
      text,
    );
  return qualified && middling && !emphatic;
}
