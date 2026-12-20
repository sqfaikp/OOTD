import type { Query, Session, WebEvidence } from './domain.ts';

export const memorySize = 6;

// The rules engine has no chat model. Reuse the last stated occasion only if it didn't change.
export function ruleText(query: Query, session?: Session) {
  const scene = /通勤|商务|上班|面试|运动|跑步|工装风|户外|看展|约会|休闲|日系/;
  if (scene.test(query.text)) return query.text;
  const recent = session?.turns
    ?.slice()
    .reverse()
    .find((t) => t.kind === 'plan' && scene.test(t.user));
  const occasion = recent?.user.match(scene)?.[0];
  return occasion ? occasion + '，' + query.text : query.text;
}

// Only plain text crosses the API boundary. Images, file references and version history stay local.
export function conversationContext(session?: Session) {
  const history = (session?.turns ?? []).slice(-memorySize).map(({ user, assistant }) => ({
    user: user.slice(0, 160),
    assistant: assistant.slice(0, 600),
  }));
  const current =
    session?.looks
      .map(
        (look, i) =>
          (i === session.index ? '当前' : '') +
          '第' +
          (i + 1) +
          '套 ' +
          look.title +
          ' · ' +
          look.items.map((item) => item.name).join('、') +
          (i === session.index ? '。' + look.reason : ''),
      )
      .join('\n')
      .slice(0, 2400) ?? '';
  return { history, current };
}

export function appendTurn(
  session: Session,
  user: string,
  ai: boolean,
  reply?: string,
  web?: WebEvidence,
): Session {
  const look = session.looks[session.index];
  const assistant =
    reply || [look.title, look.items.map((i) => i.name).join('、'), look.reason].join(' · ');
  const turn = {
    ...(web && { web }),
    user: user || (session.query.mode === 'closet' ? '从衣橱搭配' : '生成穿搭'),
    assistant,
    ai,
    kind: reply ? ('reply' as const) : ('plan' as const),
  };
  return { ...session, turns: [...(session.turns ?? []), turn].slice(-memorySize) };
}

export function ruleAnswer(query: Query, session?: Session) {
  if (/记得|我刚才|我之前|我说过/.test(query.text)) {
    const history = session?.turns?.map((turn) => turn.user);
    return history?.length
      ? '你刚才说过「' + history.join('」「') + '」。'
      : '这是新对话，还没有之前的需求。';
  }
  const n = query.text.match(/第([一二三四五六1-6])套/)?.[1];
  const index = n ? (Number(n) || '一二三四五六'.indexOf(n) + 1) - 1 : session?.index;
  const look = index === undefined ? undefined : session?.looks[index];
  if (!look)
    return n
      ? '没有这一套，可以换个编号再问。'
      : '可以告诉我想穿的单品、场合或气温，我可以先帮你搭一套。';
  if (/为什么|为何|理由|解释|怎么穿/.test(query.text))
    return look.reason + (look.advice?.tip ?? '');
  return '免费规则可以说明这套的搭配理由或修改单品。更具体的问题请用 DeepSeek 继续聊。';
}
