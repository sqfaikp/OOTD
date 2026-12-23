import { useRef, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { pickPhotos } from './pickImages';
import { CategoryPicker, RecognitionConsent } from './Recognition';
import { BatchEntry } from './BatchEntry';
import { canAddMain, type Draft } from './intake';
import * as Clipboard from 'expo-clipboard';
import { categories, type Item, type Category } from './domain';
import { changeGarment, selectMain, useStudio, wardrobeGuard } from './store';
import { ApiError, remote, stylist } from './service';
import { referencePhoto } from './references';
import { Button, Photo, Row, Sheet, s } from './ui';
import { localId } from './archive';

export async function pickImage(camera: boolean, category: Category): Promise<Item | undefined> {
  const [photo] = await pickPhotos(camera);
  return photo && { ...photo, category };
}
export async function saveToCloset(item: Item) {
  await changeGarment('create', item);
  return item;
}

export function ManualEntry({
  category: fixed,
  close,
  onSaved,
}: {
  category?: Category;
  close: () => void;
  onSaved: (item: Item) => void;
}) {
  const [category, setCategory] = useState<Category | undefined>(fixed);
  const [name, setName] = useState('');
  const [issue, setIssue] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const owned = useStudio((s) => s.owned);
  const duplicate = owned.some((i) => i.category === category && i.name === name.trim());
  async function submit() {
    if (!category || !name.trim() || locked.current) return;
    locked.current = true;
    setSaving(true);
    try {
      const item = await saveToCloset({ id: 'item-' + localId(), category, name: name.trim() });
      onSaved(item);
    } catch (e) {
      setIssue(e instanceof ApiError ? e.message : '保存失败，请重试。');
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }
  return (
    <Sheet
      title={fixed ? '补录' + categories[fixed] : '手动录入'}
      close={() => {
        if (!locked.current) close();
      }}
    >
      <Text style={s.muted}>仅录入你已有的衣物。没有照片也能搭配，试穿时只提供文字描述。</Text>
      {!fixed && (
        <View style={s.row}>
          {(Object.keys(categories) as Category[]).map((c) => (
            <Button
              title={categories[c]}
              key={c}
              small
              black={category === c}
              disabled={saving}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>
      )}
      <TextInput
        value={name}
        editable={!saving}
        accessibilityLabel="衣物名称"
        onChangeText={setName}
        style={s.field}
        maxLength={48}
        placeholder={
          fixed
            ? {
                top: '如 白色圆领短袖',
                bottom: '如 深蓝直筒牛仔裤',
                footwear: '如 米白低帮帆布鞋',
                outerwear: '如 黑色短款夹克',
              }[fixed]
            : '填写颜色和款式，如深灰直筒西裤'
        }
      />
      {duplicate && <Text style={s.notice}>衣橱中已有同名单品，确认后会新增一件。</Text>}
      {!!remote && <Text style={s.muted}>衣物资料和已保存的照片会同步到当前账号。</Text>}
      {!!issue && <Text style={s.notice}>{issue}</Text>}
      <View style={s.row}>
        <Button title="取消" disabled={saving} onPress={close} />
        <Button
          title={saving ? '保存中…' : '保存到衣橱'}
          disabled={saving || !category || !name.trim()}
          black
          onPress={submit}
        />
      </View>
    </Sheet>
  );
}

export function usePhoto(target: 'main' | 'closet') {
  const [menu, setMenu] = useState(false);
  const [batch, setBatch] = useState<Draft[]>();
  const [manual, setManual] = useState(false);
  const [pending, setPending] = useState<Item>();
  const [categoryChosen, setCategoryChosen] = useState(false);
  const [issue, setIssue] = useState('');
  const [saving, setSaving] = useState(false);
  const enabled = useStudio((s) => s.capabilities.deepseek);
  const automatic = useStudio((s) => s.autoIdentify);
  const [correcting, setCorrecting] = useState(false);
  const [consenting, setConsenting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const locked = useRef(false);
  function close() {
    if (locked.current) return;
    setConsenting(false);
    setMenu(false);
    setManual(false);
    setBatch(undefined);
    setPending(undefined);
    setIssue('');
  }
  async function recognize(item: Item) {
    if (locked.current || !enabled) return;
    const active = wardrobeGuard();
    setConsenting(false);
    locked.current = true;
    setProcessing(true);
    setIssue('');
    try {
      const photo = await referencePhoto(item);
      if (!active()) return;
      if (!photo) throw Error();
      const result = await stylist.identify(photo);
      if (!active()) return;
      setPending({ ...item, ...result, name: item.name.trim() || result.name });
      setCategoryChosen(true);
    } catch (e) {
      setIssue(e instanceof ApiError ? e.message : '无法处理照片，请手动填写。');
    } finally {
      locked.current = false;
      setProcessing(false);
      setConsenting(false);
    }
  }
  async function startBatch(camera: boolean) {
    if (locked.current) return;
    locked.current = true;
    setIssue('');
    try {
      const active = wardrobeGuard();
      const rows = await pickPhotos(camera, !camera);
      if (active() && rows.length) setBatch(rows);
    } catch (e) {
      setIssue(e instanceof Error ? e.message : '无法打开照片。');
    } finally {
      locked.current = false;
    }
  }
  async function pick(camera: boolean) {
    if (locked.current) return;
    const active = wardrobeGuard();
    setIssue('');
    try {
      const photo = await pickImage(camera, 'top');
      if (!active()) return;
      if (photo) {
        setCorrecting(false);
        setCategoryChosen(false);
        setPending(photo);
        if (enabled && automatic) void recognize(photo);
        else setConsenting(enabled);
      } else close();
    } catch (e) {
      setMenu(true);
      setIssue(
        e instanceof Error && e.message.includes('相机权限')
          ? e.message
          : '无法打开图片，请重试或选择其他照片。',
      );
    }
  }
  async function confirm() {
    if (!pending || !categoryChosen || saving) return;
    const item = { ...pending, name: pending.name.trim() || '我的' + categories[pending.category] };
    if (target === 'main') {
      selectMain(item);
      close();
      return;
    }
    setSaving(true);
    try {
      await saveToCloset(item);
      close();
    } catch (e) {
      setIssue(e instanceof ApiError ? e.message : '照片未能保存，请检查设备空间后重试。');
    } finally {
      setSaving(false);
    }
  }
  const sheet = batch ? (
    <BatchEntry initial={batch} close={close} />
  ) : manual ? (
    <ManualEntry close={close} onSaved={close} />
  ) : pending ? (
    <Sheet title={target === 'main' ? '确认主单品' : '确认入橱'} close={close}>
      <Photo item={pending} height={210} />
      {processing ? (
        <Text accessibilityLiveRegion="polite" style={s.body}>
          DeepSeek 正在识别衣物…
        </Text>
      ) : consenting && enabled ? (
        <RecognitionConsent
          count={1}
          skip={() => setConsenting(false)}
          start={() => recognize(pending)}
        />
      ) : (
        <>
          {enabled && !categoryChosen && (
            <Button
              title={automatic ? '重新识别' : '启用 DeepSeek 识别'}
              icon="star"
              onPress={() => setConsenting(true)}
            />
          )}
          {pending.details && <Text style={s.notice}>{pending.details}</Text>}
          {remote && target === 'closet' && (
            <Text style={s.muted}>确认入橱后，照片会压缩并随衣物资料同步到账号。</Text>
          )}
          {!categoryChosen && <Text style={s.notice}>请选择单品类别</Text>}
          <CategoryPicker
            value={categoryChosen ? pending.category : undefined}
            expanded={correcting || !enabled}
            disabled={saving}
            change={(category) => {
              setCategoryChosen(true);
              setIssue('');
              setPending({
                ...pending,
                category,
                name: pending.name === '我的' + categories[pending.category] ? '' : pending.name,
                details: category === pending.category ? pending.details : undefined,
              });
            }}
          />
          <TextInput
            accessibilityLabel="单品名称"
            placeholder={
              categoryChosen
                ? '我的' + categories[pending.category] + '（可填写颜色和款式）'
                : '可填写颜色和款式，如黑灰迷彩工装裤'
            }
            style={s.field}
            maxLength={36}
            value={pending.name}
            onChangeText={(name) => setPending({ ...pending, name, details: undefined })}
          />
          {issue && <Text style={s.notice}>{issue}</Text>}
          <View style={s.row}>
            <Button title="取消" disabled={saving} onPress={close} />
            <Button
              black
              disabled={saving || !categoryChosen}
              title={target === 'main' ? '确认使用' : '保存到衣橱'}
              onPress={confirm}
            />
          </View>
        </>
      )}
    </Sheet>
  ) : menu ? (
    <Sheet title={target === 'main' ? '选择主单品' : '添加衣物'} close={close}>
      <Text style={s.muted}>
        {enabled && automatic
          ? '选图或拍照后自动发送给 DeepSeek 识别，按量计费。请避开个人信息。'
          : '确认上传前照片保留在本机，请先裁掉无关信息。'}
      </Text>
      {issue && <Text style={s.notice}>{issue}</Text>}
      {target === 'closet' && (
        <>
          <Row
            icon="image"
            title="批量选图"
            note="从相册多选，每张一件"
            onPress={() => startBatch(false)}
          />
          <Row
            icon="camera"
            title="连续拍照"
            note="逐件拍摄，最后一起入橱"
            onPress={() => startBatch(true)}
          />
          <View style={s.divider} />
        </>
      )}
      <Row icon="camera" title="拍照" onPress={() => pick(true)} />
      <Row icon="image" title="从相册选" onPress={() => pick(false)} />
      {target === 'closet' && (
        <Row
          icon="pencil"
          title="手动录入"
          note="直接填写衣物名称和类别"
          onPress={() => setManual(true)}
        />
      )}
    </Sheet>
  ) : null;
  function edit(item: Item) {
    setCorrecting(true);
    setIssue('');
    setCategoryChosen(true);
    setPending(item);
  }
  return { pick, open: () => setMenu(true), edit, sheet };
}
export function Detail({
  item,
  close,
  closet = false,
  onUse,
  onReplace,
}: {
  item: Item;
  close: () => void;
  closet?: boolean;
  onUse?: () => void;
  onReplace?: () => void;
}) {
  const [word, setWord] = useState(item.keyword || item.name);
  const [copied, setCopied] = useState('复制搜索词');
  const [removing, setRemoving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState(item.category);
  const [issue, setIssue] = useState('');
  const syncing = useStudio((x) => x.syncing);
  const owned = useStudio((s) => s.owned);
  const inCloset = owned.some((i) => i.id === item.id);
  async function copy() {
    try {
      setCopied((await Clipboard.setStringAsync(word.trim())) ? '已复制' : '请长按文字复制');
    } catch {
      setCopied('请长按文字复制');
    }
  }
  async function commit(action: 'edit' | 'remove') {
    if (action === 'remove' && !removing) {
      setRemoving(true);
      return;
    }
    try {
      await changeGarment(action, {
        ...item,
        name: name.trim(),
        category,
        keyword: name.trim(),
        details: undefined,
      });
      close();
    } catch (e) {
      setIssue(e instanceof ApiError ? e.message : '保存失败，请重试。');
    }
  }
  if (editing)
    return (
      <Sheet title="编辑衣物" close={close}>
        <Photo item={item} height={150} />
        <TextInput
          accessibilityLabel="修改衣物名称"
          style={s.field}
          maxLength={48}
          value={name}
          onChangeText={setName}
        />
        <View style={s.row}>
          {(Object.keys(categories) as Category[]).map((c) => (
            <Button
              key={c}
              title={categories[c]}
              small
              black={c === category}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>
        {issue && <Text style={s.notice}>{issue}</Text>}
        <Button
          title="保存修改"
          black
          disabled={!name.trim() || syncing}
          onPress={() => commit('edit')}
        />
      </Sheet>
    );
  return (
    <Sheet title={item.name} close={close}>
      <Photo item={item} height={200} />
      <Text style={s.muted}>
        {categories[item.category]} ·{' '}
        {inCloset
          ? '已在衣橱 · ' + (/^W0[1-4]$/.test(item.id) ? item.id + ' 测试样品' : '自行录入')
          : '未录入衣橱'}
      </Text>
      <Text style={s.label}>商品搜索词</Text>
      <TextInput
        accessibilityLabel="搜索词"
        style={s.field}
        value={word}
        onChangeText={(v) => {
          setWord(v);
          setCopied('复制搜索词');
        }}
      />
      <Button title={copied} icon="copy" disabled={!word.trim()} onPress={copy} />
      {onReplace && <Button black title="替换这件" icon="pencil" onPress={onReplace} />}
      {onUse && <Button title="用这件搭配" icon="hanger" black onPress={onUse} />}
      {closet && !/^W0[1-4]$/.test(item.id) && (
        <Button title="编辑衣物" icon="pencil" onPress={() => setEditing(true)} />
      )}
      {issue && <Text style={s.notice}>{issue}</Text>}
      {closet && (
        <Button
          title={removing ? '确认移出衣橱' : '移出衣橱'}
          disabled={syncing}
          onPress={() => commit('remove')}
        />
      )}
    </Sheet>
  );
}

export function AddMainToCloset({ item }: { item: Item }) {
  const owned = useStudio((state) => state.owned);
  const syncing = useStudio((state) => state.syncing);
  const [open, setOpen] = useState(false);
  const [issue, setIssue] = useState('');
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  if (!canAddMain(item, owned)) return null;
  function close() {
    if (!locked.current) setOpen(false);
  }
  async function submit() {
    if (locked.current) return;
    locked.current = true;
    setSaving(true);
    try {
      await saveToCloset(item);
      setOpen(false);
    } catch (error) {
      setIssue(error instanceof ApiError ? error.message : '保存失败，请核对衣橱后重试。');
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }
  return (
    <View style={[s.row, { width: '100%' }]}>
      <Button
        title="主单品加入衣橱"
        icon="hanger"
        onPress={() => {
          setIssue('');
          setOpen(true);
        }}
      />
      {open && (
        <Sheet title="确认入橱" close={close}>
          <Photo item={item} height={180} />
          <Text style={s.label}>
            {categories[item.category]} · {item.name}
          </Text>
          <Text style={s.body}>
            已经拥有这件衣物吗？确认后照片和资料会同步到当前账号。还在考虑购买时，可以先搭配。
          </Text>
          {!!issue && <Text style={s.notice}>{issue}</Text>}
          <View style={s.row}>
            <Button title="暂不入橱" disabled={saving} onPress={close} />
            <Button black title="确认加入衣橱" disabled={saving || syncing} onPress={submit} />
          </View>
        </Sheet>
      )}
    </View>
  );
}
