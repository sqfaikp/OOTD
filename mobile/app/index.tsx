import { useState, useRef, useCallback } from 'react';
import { asksAboutGaps } from '../src/shopping';
import { Purchase, GapAnalysis } from '../src/WardrobeInsights';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Keyboard,
  Platform,
  ActivityIndicator,
  StyleSheet,
  Switch,
  Linking,
} from 'react-native';
import { router } from 'expo-router';
import {
  knit,
  queryFor,
  requestedMode,
  requestText,
  isItemChange,
  changeByText,
  type Mode,
  type Query,
  type Session,
  type WebEvidence,
} from '../src/domain';
import { appendTurn, memorySize } from '../src/conversation';
import { recommend, selectMain, update, useStudio, record } from '../src/store';
import {
  Action,
  Button,
  Icon,
  Page,
  Photo,
  Tap,
  s,
  Badge,
  ink,
  gray,
  soft,
  Row,
  Sheet,
} from '../src/ui';
import { AddMainToCloset, usePhoto } from '../src/photos';
import { Results } from '../src/Results';
import { Collection } from '../src/Collection';

function Sources({ web }: { web: WebEvidence }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const stamp = new Date(web.checkedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const time =
    stamp.getFullYear() +
    '/' +
    pad(stamp.getMonth() + 1) +
    '/' +
    pad(stamp.getDate()) +
    ' ' +
    pad(stamp.getHours()) +
    ':' +
    pad(stamp.getMinutes());
  return (
    <View style={{ gap: 6 }}>
      <Tap
        label={open ? '收起联网来源' : '查看联网来源'}
        onPress={() => setOpen(!open)}
        style={[s.row, { alignSelf: 'flex-start', minHeight: 36 }]}
      >
        <Text style={s.badge}>已联网 · {time}</Text>
        <Text style={s.muted}>{open ? '收起' : web.sources.length + ' 个来源'}</Text>
        <Icon name="right" size={14} />
      </Tap>
      {open &&
        web.sources.map((source) => (
          <Tap
            key={source.url}
            label={source.title}
            style={{ alignItems: 'flex-start', minHeight: 44 }}
            onPress={() => {
              if (/^https:\/\//i.test(source.url))
                void Linking.openURL(source.url).catch(() => setFailed(true));
            }}
          >
            <Text style={s.body} numberOfLines={1}>
              {source.title} ↗
            </Text>
            <Text numberOfLines={1} style={s.muted}>
              {source.url.split('/')[2]}
            </Text>
          </Tap>
        ))}
      {open && failed && <Text style={s.muted}>无法打开来源链接。</Text>}
    </View>
  );
}

function Messages({ session, focus }: { session: Session; focus: (y: number) => void }) {
  const turns = session.turns ?? [];
  return (
    <>
      {turns.map(({ user, assistant, kind, ai, web }, i) => {
        const latest = i === turns.length - 1;
        return (
          <View
            key={i + '-' + user}
            onLayout={
              latest
                ? (event) => focus(event.nativeEvent.layout.y - (kind === 'reply' ? 144 : 0))
                : undefined
            }
            style={{ gap: 10 }}
          >
            <Text style={[s.notice, { alignSelf: 'flex-end', maxWidth: '90%' }]}>{user}</Text>
            {web && <Sources web={web} />}
            {(!latest || kind === 'reply') && (
              <View style={{ gap: 4, paddingHorizontal: 2 }}>
                <Text style={s.muted}>{ai ? 'DeepSeek' : '免费规则'}</Text>
                <Text selectable style={s.body}>
                  {assistant}
                </Text>
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}

export default function Home() {
  const { main, owned, draft, busy, session, error, preference, capabilities, autoIdentify } =
    useStudio();
  const [choice, setChoice] = useState<Query>();
  function start(query: Query, deepseek = false) {
    setChoice(undefined);
    if (!deepseek) query = { ...query, webSearch: false };
    // Only an explicitly selected main item should override the user's original wording.
    void recommend(
      deepseek && query.inferredMain ? { ...query, main: undefined, inferredMain: false } : query,
      deepseek,
    );
  }
  const photos = usePhoto('main');
  const closetPhotos = usePhoto('closet');
  const [analysis, setAnalysis] = useState<'buy' | 'gaps'>();
  const showPurchase = useCallback(() => setAnalysis('buy'), []);
  function add() {
    setAnalysis(undefined);
    closetPhotos.open();
  }
  const [history, setHistory] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  function send(text: string, mode?: Mode) {
    text = text.trim();
    if (useStudio.getState().busy || choice || (!text && !mode)) return;
    Keyboard.dismiss();
    const query = queryFor(text, owned, main, session?.query, mode, !!session?.turns?.at(-1)?.web);
    const search = query.webSearch;
    if (!mode && !search && asksAboutGaps(text)) {
      update({ draft: '', error: '' });
      setAnalysis('gaps');
      return;
    }
    if (!search && !mode && session?.looks.length && /值得买吗|值不值得买|值得入手吗/.test(text)) {
      update({ draft: '', error: '' });
      showPurchase();
      return;
    }
    if (!search && session?.looks.length && !mode && isItemChange(text) && !session.deepseek) {
      try {
        record(appendTurn(changeByText(session, text, owned), text, false));
      } catch (e) {
        update({ error: e instanceof Error ? e.message : '无法修改这套搭配。' });
      }
      scroll.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    if (
      !capabilities.deepseek &&
      !main &&
      !session &&
      !mode &&
      /^(你好|嗨|在吗|搭配|怎么穿|hi)[？?！!。]*$/i.test(text)
    ) {
      update({ error: '想去哪里，或者想穿哪件衣服？可以告诉我场合或风格。' });
      return;
    }
    scroll.current?.scrollTo({ y: 0, animated: false });
    query.text = text || (query.mode === 'free' ? preference : '');
    // Direct inventory commands can be answered immediately without a paid model call.
    const useInventory =
      !mode &&
      query.intent !== 'ask' &&
      requestedMode(text) === 'closet' &&
      !search &&
      !/DeepSeek|AI/i.test(text);
    if (capabilities.deepseek && !useInventory) setChoice(query);
    else start(query);
  }
  const prompts = main
    ? ['这件怎么穿适合通勤？', '只用衣橱里的衣服，帮我搭配']
    : ['周末去看展，想穿得轻松一点', '只用衣橱里的衣服，帮我搭一套'];
  return (
    <Page>
      <View style={s.head}>
        {session ? (
          <>
            <Action icon="back" label="返回选衣" onPress={() => selectMain(main)} />
            <Text style={s.h2}>AI 搭配</Text>
          </>
        ) : (
          <Text style={styles.logo}>OOTD</Text>
        )}
        <View style={s.flex} />
        {(session?.turns?.length ?? 0) > 1 ? (
          <Tap
            label="查看本次对话上文"
            onPress={() => scroll.current?.scrollTo({ y: 0, animated: true })}
            style={{ minHeight: 44 }}
          >
            <Text style={s.badge}>↑ 查看上文</Text>
          </Tap>
        ) : (
          <Badge />
        )}
        <Action icon="history" label="历史对话" onPress={() => setHistory(true)} />
        <Action icon="plus" label="新对话" onPress={() => selectMain()} />
      </View>
      <ScrollView
        ref={scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
      >
        {busy ? (
          <View style={[s.center, s.flex, { gap: 16 }]}>
            <ActivityIndicator color={ink} />
            <Text accessibilityLiveRegion="polite" style={s.body}>
              已收到，正在整理搭配…
            </Text>
          </View>
        ) : session ? (
          <>
            <Messages
              session={session}
              focus={(y) => scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: false })}
            />
            {!!session.looks.length && (
              <Results key={session.id} session={session} onBuy={showPurchase} />
            )}
          </>
        ) : (
          <>
            {main ? (
              <View style={[s.box, s.center]}>
                <Photo item={main} height={160} width={160} />
                <Tap onPress={photos.open} style={[s.row, styles.change]}>
                  <Icon name="camera" size={16} />
                  <Text style={s.body}>换图</Text>
                </Tap>
                {main.uri && !owned.some((item) => item.id === main.id) ? (
                  <Tap label="修改主单品" style={s.row} onPress={() => photos.edit(main)}>
                    <Text style={s.label}>{main.name}</Text>
                    <Text style={s.muted}>修改类别和名称</Text>
                  </Tap>
                ) : (
                  <Text style={s.label}>{main.name}</Text>
                )}
                <AddMainToCloset key={main.id} item={main} />
                {main.uri && (
                  <Text style={s.muted}>
                    {capabilities.seedream
                      ? '先生成搭配清单，再确认用这张照片生成试穿图。'
                      : '当前只能预览搭配，未启用 AI 试穿。'}
                  </Text>
                )}
                <View style={[s.row, { width: '100%' }]}>
                  <Button title="从衣橱搭配" icon="hanger" onPress={() => send(draft, 'closet')} />
                  <Button
                    title={main.uri && !capabilities.seedream ? '预览搭配' : '生成穿搭'}
                    icon="star"
                    black
                    onPress={() => send(draft, 'free')}
                  />
                </View>
              </View>
            ) : (
              <>
                <View style={[s.box, s.center, { minHeight: 204, gap: 16 }]}>
                  <Tap onPress={photos.open} style={{ gap: 10 }}>
                    <Icon name="camera" size={38} />
                    <Text style={s.h2}>上传一件单品</Text>
                  </Tap>
                  <View style={[s.row, { width: '86%', gap: 10 }]}>
                    <Button icon="camera" title="拍照" onPress={() => photos.pick(true)} />
                    <Button icon="image" title="从相册选" onPress={() => photos.pick(false)} />
                  </View>
                  <Text style={s.muted}>
                    {autoIdentify && capabilities.deepseek
                      ? '选图后自动发送给 DeepSeek 识别，按量计费'
                      : '生成搭配后照片随记录同步，不会自动入橱'}
                  </Text>
                </View>
                <View style={s.outline}>
                  <Row
                    item={knit}
                    title="试试灰色亨利领针织衫"
                    note="示例单品 · 查看搭配样片"
                    onPress={() => selectMain(knit)}
                  />
                </View>
              </>
            )}
            <View style={{ marginTop: 'auto', paddingTop: 18, gap: 10, alignItems: 'flex-start' }}>
              <Text style={s.muted}>{main ? '补充你的穿搭需求' : '也可以直接聊穿搭'}</Text>
              {prompts.map((text) => (
                <Tap
                  key={text}
                  style={[s.row, s.outline, { minHeight: 44, backgroundColor: '#fafafa' }]}
                  onPress={() => send(text)}
                >
                  <Text style={s.body}>{text}</Text>
                  <View style={{ transform: [{ rotate: '45deg' }] }}>
                    <Icon name="send" size={16} color={gray} />
                  </View>
                </Tap>
              ))}
            </View>
          </>
        )}
      </ScrollView>
      {error ? (
        <View style={styles.problem} accessibilityRole="alert">
          <Text style={s.body}>{error}</Text>
          {error.includes('衣橱') && (
            <Tap label="去衣橱补录" onPress={() => router.navigate('/wardrobe')}>
              <Text style={s.label}>去衣橱补录 →</Text>
            </Tap>
          )}
        </View>
      ) : (
        <Text style={s.muted}>
          {capabilities.seedream
            ? '试穿按张计费，确认后才会上传参考图。'
            : capabilities.deepseek
              ? '仅支持识图和搭配。试穿服务未启用。'
              : Platform.OS === 'web'
                ? '当前仅预览。电脑上请运行「启动 OOTD AI.cmd」生成试穿图。'
                : '后端规则预览 · 未启用试穿服务。'}
        </Text>
      )}
      {choice && (
        <Sheet
          title={choice.intent === 'ask' ? '继续对话' : '选择搭配方式'}
          close={() => setChoice(undefined)}
        >
          <Text style={s.label}>
            {choice.intent === 'ask'
              ? '只回答问题，保留当前搭配'
              : choice.mode === 'closet'
                ? '从衣橱搭配'
                : '生成穿搭'}
            {choice.intent !== 'ask' && choice.count ? ' · ' + choice.count + ' 套' : ''}
            {choice.main && !choice.inferredMain ? ' · ' + choice.main.name : ''}
          </Text>
          <Text style={s.body}>
            使用 DeepSeek 会按量计费。此次会发送需求文字、主单品资料
            {choice.mode === 'closet' ? '和可选衣物的编号、名称与类别' : ''}，不发送照片。
            {session &&
              '会附上最近 ' +
                Math.min(session.turns?.length ?? 0, memorySize) +
                ' 轮问答和当前搭配的文字信息。'}
          </Text>
          <View style={s.row}>
            <View style={s.flex}>
              <Text style={s.label}>联网搜索</Text>
              <Text style={s.muted}>
                仅本轮 DeepSeek 使用，可查天气和实时信息。免费规则不联网。
              </Text>
            </View>
            <Switch
              accessibilityLabel="联网搜索"
              trackColor={{ true: ink, false: '#ddd' }}
              value={!!choice.webSearch}
              onValueChange={(webSearch) => setChoice({ ...choice, webSearch })}
            />
          </View>
          {choice.text && <Text style={s.notice}>{requestText(choice)}</Text>}
          {choice.intent !== 'ask' && main?.uri && capabilities.seedream && (
            <Text style={s.notice}>
              两种方式都会先列出单品。下一步可单独确认 Seedream 试穿，或取消只看清单。
            </Text>
          )}
          <Button black title="确认使用 DeepSeek" icon="star" onPress={() => start(choice, true)} />
          <Button title="使用免费规则" onPress={() => start(choice)} />
        </Sheet>
      )}
      <View style={styles.composer}>
        <Action icon="plus" label="选择图片" disabled={busy} onPress={photos.open} />
        <TextInput
          value={draft}
          editable={!busy}
          onChangeText={(draft) => update({ draft, error: '' })}
          accessibilityLabel="穿搭需求"
          maxLength={140}
          placeholder={
            busy ? '正在整理搭配…' : session ? '继续问，或说「只要一套」' : '说说你的穿搭需求'
          }
          placeholderTextColor={gray}
          returnKeyType="send"
          onSubmitEditing={({ nativeEvent }) => send(nativeEvent.text)}
          style={styles.input}
        />
        <Tap
          label="发送"
          disabled={busy || !draft.trim()}
          onPress={() => send(useStudio.getState().draft)}
          style={styles.send}
        >
          {busy ? (
            <ActivityIndicator color="white" size="small" />
          ) : (
            <Icon name="send" size={19} color="white" />
          )}
        </Tap>
      </View>
      {photos.sheet}
      {closetPhotos.sheet}
      {analysis === 'gaps' && <GapAnalysis close={() => setAnalysis(undefined)} add={add} />}
      {analysis === 'buy' && session && (
        <Purchase session={session} close={() => setAnalysis(undefined)} add={add} />
      )}
      {history && <Collection kind="history" close={() => setHistory(false)} />}
    </Page>
  );
}
const styles = StyleSheet.create({
  logo: { fontSize: 33, color: ink, fontWeight: '900', letterSpacing: -2.5 },
  change: {
    position: 'absolute',
    top: 12,
    right: 12,
    borderRadius: 18,
    backgroundColor: 'white',
    paddingHorizontal: 10,
    height: 36,
  },
  problem: { gap: 6, padding: 10, borderRadius: 14, backgroundColor: soft },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 19,
    backgroundColor: soft,
    minHeight: 52,
    paddingRight: 4,
    marginVertical: 10,
  },
  input: { flex: 1, fontSize: 14, paddingHorizontal: 4, color: ink, minHeight: 44 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: ink },
});
