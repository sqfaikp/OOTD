import { useRef, useState } from 'react';
import { View, Platform, Text, TextInput } from 'react-native';
import * as Picker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import * as Clipboard from 'expo-clipboard';
import { categories, type Item, type Category } from './domain';
import { changeGarment, selectMain, useStudio } from './store';
import { ApiError, remote, stylist } from './service';
import { referencePhoto } from './references';
import { Button, Photo, Row, Sheet, s } from './ui';

export async function pickImage(camera: boolean, category: Category): Promise<Item | undefined> {
  if (camera && Platform.OS !== 'web' && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw Error('未获得相机权限。请在系统设置中允许拍照，或从相册选。');
  const launch = camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync;
  const result = await launch({
    mediaTypes: ['images'],
    quality: 0.85,
    allowsEditing: true,
    base64: Platform.OS === 'web',
  });
  if (result.canceled) return;
  const asset = result.assets[0];
  const uri = asset.base64
    ? 'data:' + (asset.mimeType || 'image/jpeg') + ';base64,' + asset.base64
    : asset.uri;
  return { id: 'photo-' + Date.now(), name: '', category, uri };
}
export async function saveToCloset(input: Item) {
  const item = { ...input };
  if (Platform.OS !== 'web' && item.uri) {
    const file = new File(item.uri);
    const local = new File(Paths.document, item.id + (file.extension || '.jpg'));
    await file.copy(local);
    item.uri = local.uri;
  }
  await changeGarment('create', item);

  return item;
}
export function usePhoto(target: 'main' | 'closet') {
  const [menu, setMenu] = useState(false);
  const [pending, setPending] = useState<Item>();
  const [categoryChosen, setCategoryChosen] = useState(false);
  const [issue, setIssue] = useState('');
  const [saving, setSaving] = useState(false);
  const enabled = useStudio((s) => s.capabilities.deepseek);
  const [consenting, setConsenting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const locked = useRef(false);
  function close() {
    if (locked.current) return;
    setConsenting(false);
    setMenu(false);
    setPending(undefined);
    setIssue('');
  }
  async function recognize() {
    if (!pending || locked.current) return;
    locked.current = true;
    setProcessing(true);
    setIssue('');
    try {
      const photo = await referencePhoto(pending);
      if (!photo) throw Error();
      const result = await stylist.identify(photo);
      setPending({ ...pending, ...result });
      setCategoryChosen(true);
    } catch (e) {
      setIssue(e instanceof ApiError ? e.message : '无法处理照片，请手动填写。');
    } finally {
      locked.current = false;
      setProcessing(false);
      setConsenting(false);
    }
  }
  async function pick(camera: boolean) {
    setIssue('');
    try {
      const photo = await pickImage(camera, 'top');
      if (photo) {
        setCategoryChosen(false);
        setPending(photo);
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
  const sheet = pending ? (
    <Sheet title={target === 'main' ? '确认主单品' : '确认入橱'} close={close}>
      <Photo item={pending} height={210} />
      {consenting ? (
        <>
          <Text style={s.notice}>
            仅将上方这一张照片压缩后经后端发送给
            DeepSeek，识别一次会按量计费。请先裁掉姓名、地址等信息。
          </Text>
          <View style={s.row}>
            <Button title="返回" disabled={processing} onPress={() => setConsenting(false)} />
            <Button
              title={processing ? '识别中…' : '确认上传识别'}
              black
              disabled={processing}
              onPress={recognize}
            />
          </View>
        </>
      ) : (
        <>
          {enabled ? (
            <Button
              title="用 DeepSeek 识别"
              icon="star"
              onPress={() => {
                setIssue('');
                setConsenting(true);
              }}
            />
          ) : (
            <Text style={s.muted}>请手动选择照片中的单品类别，填写颜色和款式。</Text>
          )}
          {pending.details && <Text style={s.notice}>{pending.details}</Text>}
          {remote && target === 'closet' && (
            <Text style={s.muted}>确认后仅同步编号、名称和类别到后端。</Text>
          )}
          {!categoryChosen && <Text style={s.notice}>请选择单品类别</Text>}
          <View style={s.row}>
            {(Object.keys(categories) as Category[]).map((category) => (
              <Button
                small
                key={category}
                title={categories[category]}
                black={categoryChosen && pending.category === category}
                onPress={() => {
                  setCategoryChosen(true);
                  setPending({
                    ...pending,
                    category,
                    name:
                      pending.name === '我的' + categories[pending.category] ? '' : pending.name,
                    details: category === pending.category ? pending.details : undefined,
                  });
                }}
              />
            ))}
          </View>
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
      <Text style={s.muted}>确认上传前照片保留在本机，请先裁掉无关信息。</Text>
      {issue && <Text style={s.notice}>{issue}</Text>}
      <Row icon="camera" title="拍照" onPress={() => pick(true)} />
      <Row icon="image" title="从相册选" onPress={() => pick(false)} />
    </Sheet>
  ) : null;
  function edit(item: Item) {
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
