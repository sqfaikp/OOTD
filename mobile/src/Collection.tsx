import { Text } from 'react-native';
import { router } from 'expo-router';
import { openSession, useStudio } from './store';
import { Row, s, Sheet } from './ui';

export function Collection({ kind, close }: { kind: 'favorites' | 'history'; close: () => void }) {
  const sessions = useStudio((s) => s[kind]);
  return (
    <Sheet title={kind === 'history' ? '历史对话' : '我的收藏'} close={close}>
      <Text style={s.muted}>仅保留本次运行的记录，历史清单可能包含已移出的衣物。</Text>
      {sessions.length === 0 && <Text style={s.notice}>还没有记录，先去试试 AI 搭配吧。</Text>}
      {sessions.map((session) => {
        const look = session.looks[session.index];
        return (
          <Row
            key={
              session.id +
              '-' +
              session.index +
              '-' +
              (look?.items.map((x) => x.id).join() ?? 'chat')
            }
            title={session.turns?.at(-1)?.user || session.query.text || look?.title || '穿搭咨询'}
            item={look?.items[0]}
            note={
              look ? look.items.map((x) => x.name).join(' · ') : session.turns?.at(-1)?.assistant
            }
            onPress={() => {
              close();
              openSession(session);
              router.navigate('/');
            }}
          />
        );
      })}
    </Sheet>
  );
}
