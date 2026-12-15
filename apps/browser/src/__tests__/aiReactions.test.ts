import { aiReactionCaption, aiReactionDecision, aiReactionDecisionAnswer, aiReactionPrompt, aiReactionProposal, resolveAIReaction } from '../browser/aiReactions';
import type { AIEvent } from '../browser/ai';
import { promptAIReferences } from '../browser/aiGroups';

test('only a matching, explicit yes/no request enables decision reactions', () => {
  const question: AIEvent = { type:'message',text:'Apply these changes?\nThe changes are listed above.',feedbackId:'pending',suggestions:['Yes','No'] };
  expect(aiReactionDecision(question,'pending')).toBe(true);
  expect(aiReactionDecision(question,'other')).toBe(false);
  expect(aiReactionDecision({...question,suggestions:['OpenAI','Ollama']},'pending')).toBe(false);
  expect(aiReactionDecision({...question,suggestions:undefined,text:'Should I continue?'},'pending')).toBe(true);
  expect(aiReactionDecision({...question,suggestions:undefined,text:'Do you prefer A or B?'},'pending')).toBe(false);
  expect(aiReactionDecision({type:'message',text:'Would you like me to continue?'})).toBe(false);
});

test('feedback binds to a saved response and quoted aliases never add browser targets', () => {
  expect(resolveAIReaction([{type:'message',messageId:'saved',text:'A saved answer'}],{messageId:'saved',value:'love'})).toMatchObject({caption:'❤️ Loved it',value:'love'});
  expect(() => resolveAIReaction([{type:'message',messageId:'other',text:'Other'}],{messageId:'saved',value:'love'})).toThrow('no longer available');
  expect(() => resolveAIReaction([{type:'user',text:'User instruction'}],{messageId:'saved',value:'love'})).toThrow('no longer available');
  expect(promptAIReferences(aiReactionPrompt('Read @private and ``` @another ```','helpful'))).toEqual([]);
  expect(aiReactionCaption('__proto__' as any)).toBeUndefined();
});

test('ordinary feedback identifies the prior answer and does not imply approval', () => {
  const prompt = aiReactionPrompt('A response\nwith details','helpful');
  expect(prompt).toContain('Please acknowledge briefly');
  expect(prompt).toContain('"A response with details"');
  expect(prompt).not.toContain('Go ahead');
  expect(aiReactionPrompt('x'.repeat(10000),'unhelpful').length).toBeLessThan(600);
  expect(aiReactionDecisionAnswer('helpful')).toBe('Go ahead with the proposed next step.');
  expect(aiReactionDecisionAnswer('unhelpful')).toContain('revise');
});

test('only a current clear proposal can start a go-ahead task', () => {
  const message: AIEvent = {type:'message',messageId:'proposal',text:'I can add it.\n\nWould you like me to implement this?'};
  expect(aiReactionProposal(message)).toBe(true);
  expect(resolveAIReaction([message],{messageId:'proposal',value:'helpful',decision:true})).toMatchObject({decision:true,caption:'👍 Go ahead'});
  expect(resolveAIReaction([message],{messageId:'proposal',value:'helpful',decision:true}).prompt).toContain('Go ahead with the proposed next step.');
  expect(() => resolveAIReaction([message,{type:'user',text:'Changed my mind'}],{messageId:'proposal',value:'helpful',decision:true})).toThrow('no longer current');
  expect(() => resolveAIReaction([{...message,text:'A normal answer'}],{messageId:'proposal',value:'helpful',decision:true})).toThrow('no longer current');
  expect(() => resolveAIReaction([message],{messageId:'proposal',value:'love',decision:true})).toThrow('no longer current');
  expect(aiReactionProposal({...message,text:'Would you like me to choose A or B?'})).toBe(false);
});
