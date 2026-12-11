export interface AIFormField {
  selector: string;
  text?: string;
  values?: string[];
  checked?: boolean;
}
export function aiFormFields(value: unknown): AIFormField[] {
  if (!Array.isArray(value) || !value.length || value.length > 32)
    throw new Error('fields must contain 1–32 controls.');
  return value.map((field,index)=> {
    if (!field || typeof field !== 'object' || Array.isArray(field)) throw new Error(`Field ${index+1} must be an object.`);
    if (Object.keys(field).some(key=>!['selector','text','values','checked'].includes(key)) || typeof field.selector !== 'string' || !field.selector.trim() || field.selector.length>1000)
      throw new Error(`Field ${index+1} needs a selector and one of text, values or checked.`);
    if (['text','values','checked'].filter(key=>field[key] !== undefined).length!==1)
      throw new Error(`Field ${index+1} needs exactly one of text, values or checked.`);
    if (field.text !== undefined && (typeof field.text !== 'string' || field.text.length>10000)) throw new Error('Field text must be at most 10000 characters.');
    if (field.checked !== undefined && typeof field.checked !== 'boolean') throw new Error('checked must be boolean.');
    if (field.values !== undefined && (!Array.isArray(field.values) || !field.values.length || field.values.length>200 || field.values.some((v: unknown)=>typeof v!=='string' || v.length>1000))) throw new Error('values must contain 1–200 strings.');
    return {...field};
  });
}
/** Runs in the selected isolated page world. Return matches, never field values. */
export function verifyAIForm(fields: AIFormField[], resolve: (selector:string)=>Element) {
  return fields.map(field=> {
    try {
      const node=resolve(field.selector);
      let verified=false;
      if (field.checked !== undefined) verified=(node instanceof HTMLInputElement ? node.checked : node.getAttribute('aria-checked')==='true')===field.checked;
      else if (field.values) verified=node instanceof HTMLSelectElement && JSON.stringify(Array.from(node.selectedOptions).map(option=>option.value).sort())===JSON.stringify([...field.values].sort());
      else verified=(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement ? node.value : (node as HTMLElement).innerText)===field.text;
      return {selector:field.selector,verified,...(!verified ? {reason:'The final field state differs from the requested value. A later selection may have reset it.'} : {})};
    } catch { return {selector:field.selector,verified:false,reason:'The control is missing, hidden or ambiguous.'}; }
  });
}
