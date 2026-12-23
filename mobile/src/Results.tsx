import { memo, useState, useRef } from 'react';
import { View, Text, PanResponder, useWindowDimensions } from 'react-native';
import { attachTryOn, gaps, preview, type Session, type Item } from './domain';
import { update, useStudio, toggleFavorite, keyFor, rememberEdit, openSession } from './store';
import { stylist, ApiError } from './service';
import { referencePhoto } from './references';
import { describeProfile } from './profile';
import { images } from './images';
import { LookPreview, Action, Button, Photo, Tap, s, Sheet, ink } from './ui';
import { Editor } from './Editor';
import { AddMainToCloset, Detail } from './photos';
import { Recreate } from './Recreate';
import { originalSession } from './wardrobe';

function TryOn({ session, close }: { session: Session; close: () => void }) {
  const locked = useRef(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const { items } = session.looks[session.index];
  const profile = useStudio((s) => s.profile);
  const revision = useStudio((s) => s.profileRevision);
  async function generate() {
    if (working || locked.current) return;
    locked.current = true;
    setWorking(true);
    setError('');
    try {
      const parts = [];
      for (const item of items) parts.push({ ...item, image: await referencePhoto(item) });
      const result = await stylist.tryOn(session.query, parts, profile);
      if (session === useStudio.getState().session)
        rememberEdit(attachTryOn(session, result, revision));
      close();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '无法读取单品照片，请检查原图。');
    } finally {
      locked.current = false;
      setWorking(false);
    }
  }
  return (
    <Sheet
      title={'试穿第 ' + (session.index + 1) + ' 套'}
      close={() => {
        if (!locked.current) close();
      }}
    >
      <Text style={s.body}>
        确认后会把以下单品描述和标出的参考图经后端发送至火山方舟 Seedream 5.0
        Flash。仅生成这一套，按量计费。
      </Text>
      <Text style={s.notice}>
        {profile
          ? '本次发送画像 · ' + describeProfile(profile)
          : '默认模特 · 约 25 岁 · 175–180 cm · 匀称'}
      </Text>
      {items.map((item) => (
        <View key={item.id} style={s.row}>
          <Photo item={item} width={54} height={54} />
          <View style={s.flex}>
            <Text style={s.label}>{item.name}</Text>
            <Text style={s.muted}>
              {session.query.main?.id === item.id ? '主单品 · ' : ''}
              {item.uri || images[item.id] ? '发送参考图和描述' : '仅发送描述'}
            </Text>
          </View>
        </View>
      ))}
      <Text style={s.muted}>
        使用虚拟成年模特，效果仅供参考，不能用于判断实际尺码。试穿图随账号同步，普通图片保留 30
        天，收藏图片长期保留。
      </Text>
      {error && <Text style={s.notice}>{error}</Text>}
      <View style={s.row}>
        <Button title="取消" disabled={working} onPress={close} />
        <Button
          title={working ? '试穿生成中…' : '确认生成一张'}
          disabled={working}
          black
          onPress={generate}
        />
      </View>
    </Sheet>
  );
}
// Typing in the composer must not rebuild the image gallery on each keystroke.
export const Results = memo(function Results({
  session,
  onBuy,
}: {
  session: Session;
  onBuy: () => void;
}) {
  const { looks, index, query } = session;
  const { items, title, reason, rendered, advice } = looks[index];
  const owned = useStudio((s) => s.owned);
  const favorites = useStudio((s) => s.favorites);
  const capabilities = useStudio((s) => s.capabilities);
  const promptTryOn = useStudio((s) => s.promptTryOn);
  const revision = useStudio((s) => s.profileRevision);
  const canTry = capabilities.seedream && (!rendered || looks[index].renderRevision !== revision);
  const [target, setTarget] = useState<number>();
  const [detail, setDetail] = useState<Item>();
  const [panel, setPanel] = useState<'edit' | 'try' | 'recreate'>();
  const history = useStudio((s) => s.history);
  const original = originalSession(session, history) ?? originalSession(session, favorites);
  const liked = favorites.some((x) => keyFor(x) === keyFor(session));
  const model = preview(items);
  const height = Math.max(265, Math.min(405, useWindowDimensions().height * 0.42));
  const missing = gaps(items);
  function move(delta: number) {
    const next = index + delta;
    if (next >= 0 && next < looks.length)
      update({ session: { ...session, index: next }, error: '' });
  }
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 38) move(g.dx < 0 ? 1 : -1);
    },
  });
  return (
    <>
      <View style={s.row}>
        <View style={s.flex}>
          <Text style={s.muted}>
            {session.deepseek ? 'DeepSeek · ' : ''}
            {query.mode === 'closet' ? '从衣橱搭配' : '穿搭灵感'}　/　
            {looks.length === 1
              ? '1 套'
              : String(index + 1).padStart(2, '0') + ' — ' + String(looks.length).padStart(2, '0')}
          </Text>
          <Text style={s.h2}>{title}</Text>
        </View>
        <Action
          icon="heart"
          active={liked}
          label={liked ? '取消收藏' : '收藏这套'}
          onPress={() => toggleFavorite(session)}
        />
      </View>
      <View {...swipe.panHandlers} style={[s.row, { alignItems: 'stretch', gap: 10 }]}>
        <LookPreview items={items} height={height} rendered={rendered} />
        <View style={{ flex: 1, gap: 6 }}>
          {items.map((item) => {
            const isMain = query.main?.id === item.id;
            const inCloset = owned.some((i) => i.id === item.id);
            const note = isMain
              ? inCloset
                ? '主单品 · 衣橱'
                : item.fromWardrobe || /^W0[1-4]$/.test(item.id) || item.id.startsWith('item-')
                  ? '主单品 · 已移出衣橱'
                  : session.originalLook
                    ? item.id === 'knit'
                      ? '示例主单品'
                      : '外部主单品 · 未入橱'
                    : '主单品'
              : inCloset
                ? '衣橱 · ' +
                  (/^W0[1-4]$/.test(item.id) ? item.id : item.uri ? '已录入' : '文字录入')
                : query.mode === 'closet'
                  ? '已移出衣橱'
                  : '灵感建议';
            return (
              <Tap
                key={item.id}
                label={item.name}
                style={{ flexGrow: 1, alignItems: 'stretch' }}
                onPress={() => setDetail(item)}
              >
                <Photo item={item} height={Math.max(54, height / items.length - 49)} />
                <Text numberOfLines={2} style={{ fontSize: 13, fontWeight: '600', marginTop: 3 }}>
                  {item.name}
                </Text>
                <Text style={s.muted}>{note}</Text>
              </Tap>
            );
          })}
        </View>
      </View>
      {looks.length > 1 && (
        <View style={[s.row, { justifyContent: 'center', marginVertical: -10 }]}>
          <Action icon="back" label="上一套" disabled={index === 0} onPress={() => move(-1)} />
          {looks.map((_, i) => (
            <View
              key={i}
              style={{
                height: 6,
                width: index === i ? 18 : 6,
                borderRadius: 4,
                backgroundColor: index === i ? ink : '#d9d9db',
              }}
            />
          ))}
          <Action
            icon="right"
            label="下一套"
            disabled={index === looks.length - 1}
            onPress={() => move(1)}
          />
        </View>
      )}
      <View style={{ gap: 4 }}>
        <Text style={s.body}>{reason}</Text>
        {query.main && items.some((item) => item.id === query.main?.id) && (
          <AddMainToCloset key={query.main.id} item={query.main} />
        )}
        <Text style={s.muted}>
          {rendered
            ? 'Seedream 试穿 · AI 生成，仅供参考'
            : model
              ? '预存测试样片 · 本次未生成试穿图'
              : '单品拼图 · 本次未生成试穿图'}
        </Text>
        {query.mode === 'closet' && missing.length > 0 && (
          <Text style={s.muted}>本套未匹配到{missing.join('、')}，以右侧衣橱清单为准。</Text>
        )}
      </View>
      {query.mode === 'free' && (
        <View style={s.row}>
          <Button title="用我的衣橱复刻" icon="hanger" onPress={() => setPanel('recreate')} />
        </View>
      )}
      {original && (
        <View style={s.row}>
          <Button title="查看原搭配" icon="back" onPress={() => openSession(original)} />
        </View>
      )}
      {panel === 'recreate' && <Recreate session={session} close={() => setPanel(undefined)} />}
      {canTry && (
        <View style={s.row}>
          <Button
            black
            title={rendered ? (revision ? '按新画像试穿' : '按默认模特试穿') : 'AI 试穿当前套'}
            icon="star"
            onPress={() => setPanel('try')}
          />
        </View>
      )}
      {advice && (
        <View style={{ gap: 6 }} testID="styling-advice">
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Text style={s.label}>穿搭要点</Text>
            {advice.highlights.map((label) => (
              <Text style={s.badge} key={label}>
                {label}
              </Text>
            ))}
          </View>
          <Text style={s.body}>{advice.tip}</Text>
        </View>
      )}
      {(promptTryOn || panel === 'try') && canTry && (
        <TryOn
          session={session}
          close={() => {
            update({ promptTryOn: false });
            setPanel(undefined);
          }}
        />
      )}
      <View style={s.row}>
        <Button title="值得买吗" icon="bag" onPress={onBuy} />
        <Button
          title="修改穿搭"
          icon="pencil"
          black
          onPress={() => {
            setTarget(undefined);
            setPanel('edit');
          }}
        />
      </View>
      {detail && (
        <Detail
          item={detail}
          close={() => setDetail(undefined)}
          onReplace={
            detail.id === query.main?.id
              ? undefined
              : () => {
                  setTarget(items.indexOf(detail));
                  setDetail(undefined);
                  setPanel('edit');
                }
          }
        />
      )}
      {panel === 'edit' && (
        <Editor initialTarget={target} session={session} close={() => setPanel(undefined)} />
      )}
    </>
  );
});
