import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { clearCollection, openSession, useStudio } from './store';
import { Button, Row, s, Sheet } from './ui';

export function Collection({ kind, close }: { kind: 'favorites' | 'history'; close: () => void }) {
  const sessions = useStudio((s) => s[kind]);
  const [confirm, setConfirm] = useState(false);
  const history = kind === 'history';
  return (
    <Sheet title={kind === 'history' ? '历史对话' : '我的收藏'} close={close}>
      <Text style={s.muted}>
        {history ? '保留最近 50 条对话。' : '收藏试穿图长期保留。'}清单可能包含已移出衣橱的单品。
      </Text>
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
      {sessions.length > 0 &&
        (confirm ? (
          <>
            <Text style={s.notice}>
              {history ? '将清空历史并结束当前对话，收藏保留。' : '将清空全部收藏，对话保留。'}
              删除的记录可以在 7 天内从回收站恢复。
            </Text>
            <View style={s.row}>
              <Button title="取消" onPress={() => setConfirm(false)} />
              <Button
                black
                title="确认清空"
                onPress={async () => {
                  await clearCollection(kind);
                  close();
                }}
              />
            </View>
          </>
        ) : (
          <View style={s.row}>
            <Button title={history ? '清空历史' : '清空收藏'} onPress={() => setConfirm(true)} />
          </View>
        ))}
    </Sheet>
  );
}
