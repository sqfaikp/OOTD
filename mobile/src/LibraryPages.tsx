import { useState, useEffect } from 'react';
import { Text, View, ScrollView } from 'react-native';
import { cancelClosure, checkDevice, logout } from './auth';
import { syncNow, restoreTrash, useStudio } from './store';
import { Page, Sheet, s, Button, Row, LookPreview, Photo } from './ui';
import type { Session } from './domain';

const date = (unix: number) => new Date(unix * 1000).toLocaleString('zh-CN');

export function RecycleBin({ close }: { close: () => void }) {
  const trash = useStudio((x) => x.trash);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    void syncNow();
  }, []);
  async function restore(id: string) {
    if (busy) return;
    setBusy(id);
    setError('');
    try {
      await restoreTrash(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : '恢复失败，请重试。');
    } finally {
      setBusy('');
    }
  }
  return (
    <Sheet title="回收站" close={close}>
      <Text style={s.muted}>移出的衣物、删除的对话和取消的收藏保留 7 天，到期后自动清理。</Text>
      {error && <Text style={s.notice}>{error}</Text>}
      {trash.length === 0 && <Text style={s.notice}>暂无可恢复的记录</Text>}
      {trash.map((item) => (
        <View key={item.id} style={[s.row, s.box]}>
          <View style={{ flex: 2, gap: 4 }}>
            <Text style={s.label} numberOfLines={2}>
              {item.label}
            </Text>
            <Text style={s.muted}>
              {{ garment: '衣物', history: '对话', favorites: '收藏' }[item.kind]} ·{' '}
              {date(item.expires)} 到期
            </Text>
          </View>
          <Button
            small
            title={busy === item.id ? '恢复中' : '恢复'}
            disabled={!!busy}
            onPress={() => restore(item.id)}
          />
        </View>
      ))}
    </Sheet>
  );
}

export function PendingClosure({ deadline }: { deadline: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(task: () => Promise<void>) {
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : '请稍后再试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page>
      <View style={[s.flex, { justifyContent: 'center', gap: 18, paddingHorizontal: 8 }]}>
        <Text style={s.h1}>账号注销申请已提交</Text>
        <Text style={s.body}>
          冷静期至 {date(deadline)}
          。在此之前可撤销申请并恢复使用。到期后，账号和关联的服务端数据将被永久删除。
        </Text>
        {!!error && <Text style={s.notice}>{error}</Text>}
        <View style={s.row}>
          <Button title="退出登录" disabled={busy} onPress={() => run(logout)} />
          <Button title="撤销注销" black disabled={busy} onPress={() => run(cancelClosure)} />
        </View>
      </View>
    </Page>
  );
}

export function Offline() {
  const { history, favorites, owned } = useStudio();
  const [kind, setKind] = useState<'owned' | 'favorites' | 'history'>('owned');
  const [detail, setDetail] = useState<Session>();
  const [busy, setBusy] = useState(false);
  return (
    <Page>
      <View style={s.head}>
        <Text style={[s.h1, s.flex]}>离线浏览</Text>
        <View style={{ width: 100, flexDirection: 'row' }}>
          <Button
            small
            title={busy ? '连接中' : '重新连接'}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await checkDevice();
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      </View>
      <Text style={s.muted}>仅显示此设备已保存的内容，联网后自动同步。</Text>
      <View style={[s.row, { marginVertical: 16 }]}>
        {(['owned', 'favorites', 'history'] as const).map((k) => (
          <Button
            key={k}
            title={{ owned: '衣橱', favorites: '收藏', history: '历史' }[k]}
            small
            black={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      <ScrollView contentContainerStyle={s.content}>
        {kind === 'owned'
          ? owned.map((x) => (
              <View key={x.id} style={s.row}>
                <Photo width={78} height={90} item={x} />
                <Text style={[s.flex, s.label]}>{x.name}</Text>
              </View>
            ))
          : (kind === 'history' ? history : favorites).map((x, i) => (
              <Row
                key={i}
                item={x.looks[x.index]?.items[0]}
                title={x.query.text || x.looks[x.index]?.title || '穿搭咨询'}
                onPress={() => setDetail(x)}
              />
            ))}
        {{ owned, history, favorites }[kind].length === 0 && (
          <Text style={s.notice}>此设备暂无缓存</Text>
        )}
      </ScrollView>
      {detail && (
        <Sheet title="离线记录" close={() => setDetail(undefined)}>
          {detail.turns?.map((x, i) => (
            <View key={i}>
              <Text style={s.label}>{x.user}</Text>
              <Text style={s.body}>{x.assistant}</Text>
            </View>
          ))}
          {detail.looks.map((x, i) => (
            <View key={i} style={{ gap: 8 }}>
              <Text style={s.h2}>{x.title}</Text>
              <LookPreview items={x.items} rendered={x.rendered} height={320} />
              <Text style={s.label}>{x.items.map((item) => item.name).join(' · ')}</Text>
              <Text style={s.body}>{x.reason}</Text>
            </View>
          ))}
        </Sheet>
      )}
    </Page>
  );
}
