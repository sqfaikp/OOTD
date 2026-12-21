import { useRef, useState } from 'react';
import {
  View,
  Text,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addPreview,
  adoptVersion,
  versionsOf,
  eligible,
  preview,
  categories,
  knit,
  suggestions,
  type Session,
  type Item,
  type Query,
} from './domain';

import { useStudio, rememberEdit } from './store';
import { LookPreview, Action, Button, Icon, Page, Photo, Row, Tap, ink, line, soft, s } from './ui';
import { ApiError } from './service';
import { pickImage, saveToCloset } from './photos';

type PickerProps = { current: Item; query: Query; choose: (item: Item) => void; back: () => void };
type Source = '推荐' | '衣橱' | '描述' | '图片' | '补录';

function Replacement({ current, query, choose, back }: PickerProps) {
  const owned = useStudio((state) => state.owned);
  const strict = query.mode === 'closet';
  const sources: Source[] = strict ? ['衣橱', '补录'] : ['推荐', '衣橱', '描述', '图片'];
  const [source, setSource] = useState<Source>(sources[0]);
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState<Item>();
  const [issue, setIssue] = useState('');
  const [saving, setSaving] = useState(false);
  const category = current.category;
  const label = categories[category];
  const options = (
    source === '衣橱' ? eligible({ ...query, owned }) : [knit, ...suggestions]
  ).filter((i) => i.id !== current.id && i.category === category && i.id !== query.main?.id);
  const excluded = (text: string) => query.noCamo && text.includes('迷彩');
  async function pick(camera: boolean) {
    try {
      setIssue('');
      const picked = await pickImage(camera, category);
      if (picked) setPhoto(picked);
    } catch (e) {
      setIssue(
        e instanceof Error && e.message.includes('权限') ? e.message : '图片打开失败，请重新选择。',
      );
    }
  }
  async function confirm() {
    if (saving) return;
    const value = name.trim();
    if (excluded(value)) {
      setIssue('本次搭配已排除迷彩，请选择其他单品。');
      return;
    }
    if (source === '描述' && value && !strict) {
      const match = suggestions.find(
        (i) => i.category === category && (i.name === value || i.keyword === value),
      );
      choose(match ?? { id: 'description-' + Date.now(), name: value, category, keyword: value });
      return;
    }
    if (!photo) return;
    const item = { ...photo, name: value || '我的' + label };
    if (!strict) {
      choose(item);
      return;
    }
    setSaving(true);
    try {
      await saveToCloset(item);
      setPhoto(undefined);
      setName('');
      setSource('衣橱');
    } catch (e) {
      setIssue(e instanceof ApiError ? e.message : '未能保存照片，请检查本机空间后重试。');
    } finally {
      setSaving(false);
    }
  }
  const textOnly = source === '描述';
  return (
    <>
      <View style={s.head}>
        <Action label="返回编辑" icon="back" onPress={back} disabled={saving} />
        <Text style={s.h2}>替换{label}</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <View style={[s.box, s.row]}>
          <Photo item={current} width={68} height={68} />
          <View style={s.flex}>
            <Text style={s.muted}>当前{label}</Text>
            <Text style={s.label}>{current.name}</Text>
          </View>
        </View>
        <View style={s.row}>
          {sources.map((tab) => (
            <Button
              key={tab}
              title={tab}
              black={source === tab}
              disabled={saving}
              small
              onPress={() => {
                if (source !== tab) {
                  setSource(tab);
                  setIssue('');
                  setName('');
                  setPhoto(undefined);
                }
              }}
            />
          ))}
        </View>
        {source === '推荐' || source === '衣橱' ? (
          <>
            <Text style={s.muted}>
              {source === '推荐' ? '本地模拟建议' : '仅展示衣橱中符合本次条件的同类单品'}
            </Text>
            {options.length ? (
              <View style={s.outline}>
                {options.map((item, i) => (
                  <View key={item.id}>
                    {i > 0 && <View style={s.divider} />}
                    <Row
                      title={item.name}
                      item={item}
                      note={
                        source === '衣橱'
                          ? !/^W0[1-4]$/.test(item.id)
                            ? '自行录入'
                            : item.id + ' · 测试样品'
                          : undefined
                      }
                      onPress={() => choose(item)}
                    />
                  </View>
                ))}
              </View>
            ) : (
              <Text style={s.notice}>
                {strict
                  ? '暂无可替换的同类衣物。可以先补录，草稿会保留。'
                  : '暂无其他同类单品，可以用描述或图片替换。'}
              </Text>
            )}
          </>
        ) : (
          <>
            {!textOnly && (
              <>
                <Text style={s.muted}>
                  {strict
                    ? '请确认照片中的衣物是' +
                      label +
                      '。保存后会加入衣橱并同步，再点选它进行替换。'
                    : '照片随搭配记录同步，不自动入橱。'}
                </Text>
                {photo && <Photo item={photo} height={160} />}
                <View style={s.row}>
                  <Button icon="camera" title="拍照" disabled={saving} onPress={() => pick(true)} />
                  <Button
                    icon="image"
                    title="从相册选"
                    disabled={saving}
                    onPress={() => pick(false)}
                  />
                </View>
              </>
            )}
            <Text style={s.label}>
              {label}
              {textOnly ? '描述' : '名称'}
            </Text>
            <TextInput
              accessibilityLabel="替换单品名称"
              maxLength={48}
              editable={!saving}
              value={name}
              onChangeText={setName}
              style={s.field}
              placeholder={textOnly ? '输入颜色、版型和款式' : '我的' + label}
            />
            {issue && <Text style={s.notice}>{issue}</Text>}
            <View style={s.row}>
              <Button
                black
                title={strict ? '确认入橱' : '加入草稿'}
                disabled={saving || (textOnly ? !name.trim() : !photo)}
                onPress={confirm}
              />
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}

type Props = { session: Session; close: () => void; initialTarget?: number };
export function Editor({ session, close, initialTarget }: Props) {
  const { query, index, looks } = session;
  const look = looks[index];
  const versions = versionsOf(look);
  const active = look.active ?? 0;
  const [position, setPosition] = useState(active);
  const base = versions[position].items;
  const [changes, setChanges] = useState<Item[][]>([]);
  const draft = changes.at(-1) ?? base;
  const [target, setTarget] = useState(initialTarget);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const { height } = useWindowDimensions();
  const stageHeight = Math.min(440, Math.max(286, height * 0.48, draft.length * 95));
  const { bottom } = useSafeAreaInsets();
  const count = draft.filter((x, i) => x.id !== base[i].id).length;
  const pending = count > 0;
  const model = preview(base);
  function back() {
    if (locked.current) return;
    if (target !== undefined) setTarget(undefined);
    else close();
  }
  function move(delta: number) {
    if (pending || locked.current || !versions[position + delta]) return;
    setChanges([]);
    setError('');
    setPosition(position + delta);
  }
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      !pending && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 38) move(g.dx < 0 ? 1 : -1);
    },
  });
  function choose(item: Item) {
    if (target !== undefined && item.id !== draft[target].id)
      setChanges([...changes, draft.map((x, i) => (i === target ? item : x))]);
    setTarget(undefined);
    setError('');
  }
  async function generate() {
    if (!pending || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      // One local render per batch. No calls to model providers.
      await new Promise((resolve) => setTimeout(resolve, 240));
      const state = useStudio.getState();
      if (state.session !== session) return;
      const next = addPreview(session, draft, state.owned);
      rememberEdit(next);
      setChanges([]);
      setPosition(versionsOf(next.looks[next.index]).length - 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : '生成失败，草稿已保留，请重试。');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function apply() {
    if (pending || locked.current) return;
    try {
      rememberEdit(adoptVersion(session, position, useStudio.getState().owned));
      close();
    } catch {
      setError('此版本中有衣物已移出衣橱，请替换后重新生成。');
    }
  }
  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <Page>
        {target !== undefined ? (
          <Replacement current={draft[target]} query={query} choose={choose} back={back} />
        ) : (
          <>
            <View style={s.head}>
              <Action label="退出编辑" icon="close" disabled={busy} onPress={back} />
              <Text style={[s.h2, s.flex]}>修改穿搭</Text>
              <Text numberOfLines={1} style={[s.badge, { maxWidth: '48%' }]}>
                第 {index + 1} 套 · {look.title}
              </Text>
            </View>
            <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
              <View style={[s.row, styles.nav]}>
                <Action
                  icon="back"
                  label="上一版本"
                  disabled={pending || busy || !position}
                  onPress={() => move(-1)}
                />
                <View style={s.center}>
                  <Text style={s.label}>
                    {position ? '版本 ' + (position + 1) : '原始版本'}
                    {active === position ? ' · 已采用' : ''}
                  </Text>
                  <Text style={s.muted}>
                    {position + 1} / {versions.length}
                    {versions.length > 1 && !pending ? '　左右滑动对比' : ''}
                  </Text>
                </View>
                <Action
                  icon="right"
                  label="下一版本"
                  disabled={pending || busy || position === versions.length - 1}
                  onPress={() => move(1)}
                />
              </View>
              <View {...swipe.panHandlers} style={[s.row, { alignItems: 'stretch', gap: 12 }]}>
                <LookPreview
                  items={base}
                  rendered={versions[position].rendered}
                  height={stageHeight}
                />
                <View style={[s.flex, { gap: 8 }]}>
                  {draft.map((item, i) => {
                    const fixed = item.id === query.main?.id;
                    const dirty = item.id !== base[i].id;
                    return (
                      <Tap
                        key={item.category}
                        label={fixed ? '主单品' : '替换' + categories[item.category]}
                        disabled={busy}
                        onPress={() => {
                          if (!fixed) setTarget(i);
                        }}
                        style={[styles.part, dirty && { borderColor: ink }]}
                      >
                        <View style={[s.row, { justifyContent: 'space-between' }]}>
                          <Text style={s.muted}>
                            {fixed ? '主单品' : categories[item.category]}
                          </Text>
                          {dirty ? (
                            <Text style={styles.flag}>待预览</Text>
                          ) : fixed ? (
                            <Icon name="check" size={14} />
                          ) : (
                            <Icon name="pencil" size={14} />
                          )}
                        </View>
                        <Photo item={item} height={Math.max(36, stageHeight / draft.length - 70)} />
                        <Text numberOfLines={2} style={styles.item}>
                          {item.name}
                        </Text>
                      </Tap>
                    );
                  })}
                </View>
              </View>
              <Text style={s.muted}>
                {versions[position].rendered
                  ? 'Seedream 试穿'
                  : model
                    ? '预存测试样片'
                    : '单品拼图 · 暂无对应试穿图'}
                {pending ? '，左侧仍是修改前的效果。' : '，仅供搭配参考。'}
              </Text>
              <View style={s.box}>
                <Text style={s.label}>
                  {pending ? '已选 ' + count + ' 件待替换单品' : '点右侧单品进行替换'}
                </Text>
                <Text style={s.body}>
                  {pending
                    ? '可继续换其他单品，确认后统一生成本地预览。'
                    : query.mode === 'closet'
                      ? '仅可选用已录入的同类衣物，也可以先补录。'
                      : '可选择推荐款、衣橱单品，也可以用文字或照片指定款式。'}
                </Text>
              </View>
              {error && (
                <Text accessibilityRole="alert" style={s.notice}>
                  {error}
                </Text>
              )}
            </ScrollView>
            <View style={[s.row, { paddingVertical: 10, paddingBottom: Math.max(bottom, 12) }]}>
              {pending ? (
                <>
                  <Button
                    title="撤销"
                    disabled={busy}
                    onPress={() => {
                      setChanges(changes.slice(0, -1));
                      setError('');
                    }}
                  />
                  <View style={{ flex: 2, flexDirection: 'row' }}>
                    <Button
                      black
                      title={busy ? '正在预览…' : '预览修改'}
                      icon="star"
                      disabled={busy}
                      onPress={generate}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Button title="取消" onPress={back} />
                  <Button black title="采用此版本" disabled={position === active} onPress={apply} />
                </>
              )}
            </View>
          </>
        )}
      </Page>
    </Modal>
  );
}
const styles = StyleSheet.create({
  nav: {
    justifyContent: 'space-between',
    backgroundColor: soft,
    borderRadius: 16,
    paddingVertical: 5,
  },
  part: {
    flexGrow: 1,
    alignItems: 'stretch',
    gap: 3,
    padding: 7,
    borderWidth: 1,
    borderColor: line,
    borderRadius: 14,
  },
  item: { fontSize: 12, color: ink, fontWeight: '600' },
  flag: {
    fontSize: 10,
    fontWeight: '600',
    color: 'white',
    backgroundColor: ink,
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
});
