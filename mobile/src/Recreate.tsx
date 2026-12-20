import { useState } from 'react';
import { Text, View } from 'react-native';
import { categories, type Category, type Item, type Session } from './domain';
import { matchWardrobe, recreate, type Selection } from './wardrobe';
import { record, useStudio } from './store';
import { ManualEntry } from './photos';
import { Button, Photo, Row, Sheet, Tap, Icon, gray, soft, s } from './ui';

function origin(item: Item) {
  return /^W0[1-4]$/.test(item.id) ? item.id + ' 测试样品' : '我的衣橱';
}

export function Recreate({ session, close }: { session: Session; close: () => void }) {
  const owned = useStudio((state) => state.owned);
  const syncing = useStudio((state) => state.syncing);
  const [choices, setChoices] = useState<Selection>({});
  const [choosing, setChoosing] = useState<Category>();
  const [adding, setAdding] = useState<Category>();
  const [error, setError] = useState('');
  const { slots, matched, issue, missing } = matchWardrobe(session, owned, choices);
  const slot = slots.find((row) => row.target.category === choosing);
  function select(category: Category, id: string | null) {
    setChoices({ ...choices, [category]: id });
    setChoosing(undefined);
    setAdding(undefined);
    setError('');
  }
  function apply() {
    try {
      const state = useStudio.getState();
      if (state.session !== session || state.syncing)
        throw Error('衣橱或原搭配已更新，请重新打开。');
      const selected = Object.fromEntries(
        slots.filter((x) => !x.fixed).map((x) => [x.target.category, x.item?.id ?? null]),
      );
      const next = recreate(session, state.owned, selected);
      close();
      record(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : '请重新选择。');
    }
  }
  if (adding)
    return (
      <ManualEntry
        category={adding}
        close={() => setAdding(undefined)}
        onSaved={(item) => select(item.category, item.id)}
      />
    );
  if (choosing && slot)
    return (
      <Sheet title={'选择' + categories[choosing]} close={() => setChoosing(undefined)}>
        <Text style={s.muted}>原搭配 · {slot.target.name}</Text>
        <View style={s.outline}>
          {slot.options.map(({ item, note }) => (
            <Row
              key={item.id}
              item={item}
              title={item.name}
              note={(item.id === slot.item?.id ? '已选 · ' : '') + note + ' · ' + origin(item)}
              onPress={() => select(choosing, item.id)}
            />
          ))}
        </View>
        <View style={s.row}>
          <Button title="暂不使用" onPress={() => select(choosing, null)} />
          <Button
            title={'补录' + categories[choosing]}
            icon="plus"
            onPress={() => setAdding(choosing)}
          />
        </View>
      </Sheet>
    );
  return (
    <Sheet title="用我的衣橱复刻" close={close}>
      <View style={s.row}>
        <Text style={[s.label, s.flex]}>{session.looks[session.index].title}</Text>
        <Text style={s.badge}>已选衣橱单品 {matched} 件</Text>
      </View>
      <Text style={s.muted}>按已录入的类别、款式和颜色匹配。下方可更换或补录，原搭配会保留。</Text>
      <View style={s.outline}>
        {slots.map(({ target, item, fixed, options, note, external, skipped }, i) => {
          const category = target.category;
          const label = categories[category];
          const canChoose = options.length > 0;
          const action = canChoose ? (item ? '更换' : '选择') : '补录';
          return (
            <View key={target.id}>
              {i > 0 && <View style={s.divider} />}
              <View style={[s.row, { paddingVertical: 13 }]}>
                {item ? (
                  <Photo item={item} width={54} height={64} />
                ) : (
                  <View
                    style={[
                      s.center,
                      { width: 54, height: 64, backgroundColor: soft, borderRadius: 12 },
                    ]}
                  >
                    <Icon name="hanger" color={gray} />
                  </View>
                )}
                <View style={[s.flex, { gap: 3 }]}>
                  {!fixed && (
                    <Text style={s.muted}>
                      {label} · 原搭配 {target.name}
                    </Text>
                  )}
                  <Text style={s.label}>
                    {item?.name ??
                      (fixed ? '主单品不可用' : skipped ? '暂不使用' : '衣橱中未匹配到' + label)}
                  </Text>
                  {!!item && (
                    <Text style={s.muted}>{external ? note : note + ' · ' + origin(item)}</Text>
                  )}
                </View>
                {!fixed && (
                  <Tap
                    label={action + label}
                    style={{ minWidth: 44, minHeight: 44 }}
                    onPress={() => (canChoose ? setChoosing(category) : setAdding(category))}
                  >
                    <Text style={s.label}>{action}</Text>
                  </Tap>
                )}
              </View>
            </View>
          );
        })}
      </View>
      {(error || issue || !!missing.length) && (
        <Text style={s.notice}>
          {error || issue || '本套未加入' + missing.join('、') + '，可先采用已选的单品。'}
        </Text>
      )}
      <View style={s.row}>
        <Button title="返回原搭配" onPress={close} />
        <Button title="采用复刻搭配" black onPress={apply} disabled={!!issue || syncing} />
      </View>
      <Text style={s.muted}>复刻不调用模型，试穿需单独确认。补录的衣物会保存在衣橱中。</Text>
    </Sheet>
  );
}
