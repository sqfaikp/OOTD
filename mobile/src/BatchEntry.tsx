import { useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { categories, type Category } from './domain';
import { confirmedItem, duplicateNote, runQueue, type Draft } from './intake';
import { CategoryPicker, RecognitionConsent } from './Recognition';
import { pickPhotos } from './pickImages';
import { referencePhoto } from './references';
import { ApiError, NetworkError, stylist } from './service';
import { changeGarment, useStudio, wardrobeGuard } from './store';
import { Action, Button, Photo, Sheet, s } from './ui';

type Phase = 'review' | 'consent' | 'discard' | 'picking' | 'identify' | 'save';

export function BatchEntry({ initial, close }: { initial: Draft[]; close: () => void }) {
  const [rows, setRows] = useState(initial);
  const enabled = useStudio((state) => state.capabilities.deepseek);
  const automatic = useStudio((state) => state.autoIdentify);
  const [phase, setPhase] = useState<Phase>(enabled && !automatic ? 'consent' : 'review');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('');
  const owned = useStudio((state) => state.owned);
  const syncing = useStudio((state) => state.syncing);
  const [sameAccount] = useState(wardrobeGuard);
  const locked = useRef(false);
  const stopped = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const active = () => mounted.current && sameAccount();
  const unknown = rows.filter((row) => !row.category);
  const editable = phase === 'review';
  // Only new selections enter the automatic queue. Retries always require a user action.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (enabled && automatic) void process('identify', initial);
  }, []);

  function patch(id: string, fields: Partial<Draft>) {
    setRows((list) => list.map((row) => (row.id === id ? { ...row, ...fields } : row)));
  }
  function remove(id: string) {
    setRows((list) => list.filter((row) => row.id !== id));
  }
  function dismiss() {
    if (locked.current) return;
    if (rows.length === 0) close();
    else setPhase(editable ? 'discard' : 'review');
  }
  async function add(camera: boolean) {
    if (locked.current) return;
    locked.current = true;
    setPhase('picking');
    setNotice('');
    let extra: Draft[] = [];
    try {
      extra = await pickPhotos(camera, !camera);
      if (active()) setRows((list) => [...list, ...extra]);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : '无法读取照片，请重新选择。');
    } finally {
      locked.current = false;
      setPhase('review');
    }
    if (active() && enabled && automatic && extra.length) await process('identify', extra);
  }

  async function process(mode: 'identify' | 'save', selected?: Draft[]) {
    if (locked.current || !sameAccount()) return;
    const identifying = mode === 'identify';
    const queue = identifying ? (selected ?? unknown) : rows;
    if (!queue.length || (!identifying && unknown.length)) return;
    locked.current = true;
    stopped.current = false;
    setPhase(mode);
    setNotice('');
    let done = 0;
    let attempted = 0;
    try {
      await runQueue(
        queue,
        active,
        async (row) => {
          attempted++;
          setStatus((identifying ? '正在识别 ' : '正在保存 ') + attempted + ' / ' + queue.length);
          const item = { ...row, category: row.category ?? ('top' as Category) };
          const uri = await referencePhoto(item, identifying ? 1152 : 1440);
          if (!uri) throw Error('无法读取图片');
          if (!active()) return;
          if (identifying) return stylist.identify(uri);
          await changeGarment('create', { ...confirmedItem(row), uri });
        },
        (row, result) => {
          done++;
          if (result)
            patch(row.id, { ...result, name: row.name.trim() || result.name, error: undefined });
          else remove(row.id);
        },
        (row, e) => {
          const message = e instanceof ApiError ? e.message : '图片处理失败，请换张照片。';
          patch(row.id, { error: message });
          // Continue past individual bad pictures, stop on service or billing issues.
          return (
            !(e instanceof NetworkError) &&
            (!(e instanceof ApiError) || (identifying && message.includes('未能识别单品')))
          );
        },
        () => stopped.current,
      );
      if (!mounted.current || !sameAccount()) return;
      if (!identifying && done === queue.length) {
        close();
        return;
      }
      setNotice(
        identifying
          ? '本次识别成功 ' + done + ' / ' + queue.length + '，请核对名称和类别。'
          : '已入橱 ' + done + ' 件，剩余衣物尚未完成，请检查提示。',
      );
    } finally {
      locked.current = false;
      setPhase('review');
    }
  }

  const footer = (
    <View style={{ gap: 8, paddingVertical: 10 }}>
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={s.notice}>
          {notice}
        </Text>
      )}
      {phase === 'discard' ? (
        <>
          <Text style={s.body}>放弃剩余的 {rows.length} 件？已保存的衣物不受影响。</Text>
          <View style={s.row}>
            <Button title="继续编辑" onPress={() => setPhase('review')} />
            <Button title="放弃清单" onPress={close} />
          </View>
        </>
      ) : phase === 'consent' ? (
        <RecognitionConsent
          count={unknown.length}
          skip={() => setPhase('review')}
          start={() => process('identify')}
        />
      ) : !editable ? (
        <View style={s.row}>
          <Text accessibilityLiveRegion="polite" style={[s.label, s.flex]}>
            {phase === 'picking' ? '正在选择照片…' : status}
          </Text>
          {phase === 'identify' && (
            <Button
              title="本张后停止"
              onPress={() => {
                stopped.current = true;
                setStatus('正在完成本张…');
              }}
            />
          )}
        </View>
      ) : (
        <>
          <Text style={s.muted}>
            {unknown.length
              ? '还有 ' + unknown.length + ' 件需要分类，可手动选择。'
              : '仅保存已拥有的衣物，确认后资料和照片随账号同步。'}
          </Text>
          <View style={s.row}>
            {enabled && !!unknown.length && (
              <Button
                icon="star"
                title={automatic ? '识别剩余' : '批量识别'}
                onPress={() => setPhase('consent')}
              />
            )}
            <Button
              black
              title={'确认入橱 ' + rows.length + ' 件'}
              disabled={!!unknown.length || !rows.length || syncing}
              onPress={() => process('save')}
            />
          </View>
        </>
      )}
    </View>
  );

  return (
    <Sheet title={'批量入橱 · ' + rows.length + ' 件'} close={dismiss} footer={footer}>
      <View style={s.row}>
        <Button
          small
          icon="image"
          title="继续选图"
          disabled={!editable}
          onPress={() => add(false)}
        />
        <Button
          small
          icon="camera"
          title="再拍一件"
          disabled={!editable}
          onPress={() => add(true)}
        />
      </View>
      {!rows.length && <Text style={s.muted}>清单已空，可以继续添加照片。</Text>}
      {rows.map((row, index) => {
        const number = '第 ' + (index + 1) + ' 件';
        const duplicate = duplicateNote(row, rows, owned);
        return (
          <View style={{ gap: 8 }} testID={'draft-' + (index + 1)} key={row.id}>
            <View style={s.divider} />
            <View style={s.row}>
              <Photo item={{ ...row, category: row.category ?? 'top' }} width={72} height={84} />
              <View style={s.flex}>
                <View style={s.row}>
                  <Text style={[s.label, s.flex]}>
                    {number}
                    {!row.category
                      ? ' · 待分类'
                      : !editable
                        ? ' · ' + categories[row.category]
                        : ''}
                  </Text>
                  <Action
                    icon="close"
                    label={'移除' + number}
                    disabled={!editable}
                    onPress={() => remove(row.id)}
                  />
                </View>
                <TextInput
                  accessibilityLabel={number + '名称'}
                  style={s.field}
                  value={row.name}
                  editable={editable}
                  maxLength={48}
                  placeholder={
                    row.category ? '我的' + categories[row.category] : '颜色和款式（选填）'
                  }
                  onChangeText={(name) => patch(row.id, { name, details: undefined })}
                />
              </View>
            </View>
            {editable && (
              <CategoryPicker
                value={row.category}
                expanded={!enabled}
                change={(category) =>
                  patch(row.id, {
                    category,
                    details: row.category === category ? row.details : undefined,
                    error: undefined,
                  })
                }
              />
            )}
            {duplicate && <Text style={s.notice}>{duplicate}，保留会新增一件。</Text>}
            {row.error && <Text style={s.notice}>{row.error}</Text>}
          </View>
        );
      })}
    </Sheet>
  );
}
