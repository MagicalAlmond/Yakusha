import { POPUP, isPopup } from "../core/popups.js";

// In GetInformation, colour changes often isolate the Japanese object
// particle and counter. Sending either as a sentence produces stray words.
// Recognise only simple suffix notifications with a matching operation.
export function popupAction(item) {
  if (!isPopup(item)) return null;
  const fields = item.contexts.filter(c => /^plugins\.js:GetInformation:(Get|Lost) (Gold Text|Item Text( Num)?)$/.test(c));
  if (fields.length !== 1 || item.contexts.length !== 1) return null;
  const field = fields[0];
  const gain = field.includes(":Get ");
  const gold = field.endsWith("Gold Text");
  const multiple = field.endsWith(" Num");
  const action = gain ? /^(?:入手(?:した|しました)?|獲得(?:した|しました)?|手に入れた)[！!。…・.]*$/ :
    /^(?:失った|失いました|なくした|紛失(?:した)?)[！!。…・.]*$/;
  const body = item.key.split(new RegExp("(" + POPUP.tokens + ")", "g"));
  const slot = body.indexOf(gold ? "_num" : "_name");
  const num = body.indexOf("_num");
  if (slot < 0 || multiple && num <= slot || !gold && !multiple && num >= 0) return null;
  if (slot !== body.lastIndexOf(body[slot]) || num !== body.lastIndexOf("_num")) return null;
  let verb = -1;
  for (let i=0; i<body.length; i+=2) {
    const part = body[i].trim();
    if (i>slot && action.test(part)) {
      if (verb >= 0 || i < num) return null;
      verb = i;
    } else if (i>slot && /^[」』）】]?\s*を$/.test(part)) {
      body[i] = part.slice(0,-1).trimEnd();
    } else if (multiple && i===num+1 && part==="個") {
      body[i] = "";
    } else if (!/^[「」『』（）【】\s]*$/.test(part)) return null;
  }
  if (verb < 0) return null;
  if (multiple) body[num] = " × "+body[num];
  const before = body.slice(0,verb).join("");
  const after = body.slice(verb+1).join("");
  function restore(text) {
    // Do not turn an ambiguous or opposite verb into a successful reward.
    const value = text.replace(/[！!。…・.]+$/u,"").trim();
    const ok = gain ? /^(?:已经|已)?(?:得到|获得|取得|获取|拿到)了?$/ : /^(?:已经|已)?(?:失去|丢失|遗失|损失|失掉)了?$/;
    if (!ok.test(value)) return "";
    const status = value.replace(/^(?:已经|已)/,"").replace(/了$/,"");
    return before+" 已"+status+after;
  }
  return {source:body[verb].trim(), restore};
}
