import { useState } from 'react';
import { Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { categories, preview, type Session } from './domain';
import { comparePurchase, selectPurchasePair, wardrobeGaps, type GapAnswers } from './shopping';
import { record, save, useStudio } from './store';
import { Button, LookPreview, Photo, Sheet, Tap, s } from './ui';

type SheetActions = { close: () => void; add: () => void };

export function Purchase({ session, close, add }: SheetActions & { session: Session }) {
  const owned = useStudio((state) => state.owned);
  const preference = useStudio((state) => state.preference);
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  const { main, options, category, ownedMain } = comparePurchase(session, owned, preference);
  function choose(id: string) {
    try {
      const state = useStudio.getState();
      const selected = selectPurchasePair(session, state.owned, state.preference, id);
      close();
      record(selected);
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法使用这组搭配。');
    }
  }
  const verdict = options.length >= 2 ? '有多种搭法' : options.length ? '先试这一组' : '先别急着买';
  return (
    <Sheet title="值得买吗" close={close}>
      <View style={[s.row, { gap: 12 }]}>
        <Photo item={main} width={65} height={75} />
        <View style={[s.flex, { gap: 4 }]}>
          <Text style={s.label}>{main.name}</Text>
          <Text style={s.muted}>
            {ownedMain ? '已在衣橱 · 先用现有单品' : '待试单品 · 不会自动入橱'}
          </Text>
        </View>
      </View>
      <View style={{ gap: 5 }}>
        <Text style={s.h2}>{verdict}</Text>
        <Text style={s.body}>
          {options.length
            ? '衣橱里有 ' +
              options.length +
              ' 件' +
              categories[category] +
              '可以试配。' +
              (options.length === 1
                ? '选择较少，建议先确认是否常穿。'
                : '先看看哪组更适合你的日常。')
            : '当前衣橱里没有符合条件的组合。可以补录衣物，或返回调整要求。'}
        </Text>
      </View>
      {!options.length && <Button title="去衣橱补录" onPress={add} />}
      {options.slice(0, all ? undefined : 2).map(({ item, items, rendered, reason }, i) => {
        const sample = preview(items);
        return (
          <View
            key={item.id}
            testID="purchase-option"
            style={[s.row, { gap: 14, alignItems: 'stretch' }]}
          >
            <View style={{ width: '34%' }}>
              <LookPreview items={items} height={194} rendered={rendered} />
            </View>
            <View style={[s.flex, { gap: 7, justifyContent: 'center' }]}>
              <Text style={s.label}>
                {i === 0 ? '首选 · ' : ''}
                {item.name}
              </Text>
              <View style={s.row}>
                <Photo item={item} width={48} height={54} />
                <View style={s.flex}>
                  <Text style={s.muted}>
                    {/^W0[1-4]$/.test(item.id) ? item.id + ' · 测试样品' : '我的衣橱'}
                  </Text>
                  <Text style={s.muted}>
                    {rendered ? '已有试穿图' : sample ? '预存测试样片' : '单品拼图'}
                  </Text>
                </View>
              </View>
              <Text style={s.body}>{reason}</Text>
              <View style={s.row}>
                <Button small title="用这组搭配" onPress={() => choose(item.id)} black={i === 0} />
              </View>
            </View>
          </View>
        );
      })}
      {error && <Text style={s.notice}>{error}</Text>}
      {options.length > 2 && (
        <Button title={all ? '收起' : '查看更多'} onPress={() => setAll(!all)} />
      )}
      <Text style={s.muted}>按本机衣橱记录比较。选用后可查看清单，试穿需另行确认。</Text>
    </Sheet>
  );
}

function CopyKeyword({ keyword }: { keyword: string }) {
  const [message, setMessage] = useState('复制搜索词');
  async function copy() {
    try {
      setMessage((await Clipboard.setStringAsync(keyword)) ? '已复制' : '请长按文字复制');
    } catch {
      setMessage('请长按文字复制');
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text selectable style={s.notice}>
        {keyword}
      </Text>
      <Button small title={message} icon="copy" onPress={copy} />
    </View>
  );
}

export function GapAnalysis({ close, add }: SheetActions) {
  const owned = useStudio((state) => state.owned);
  const answers = useStudio((state) => state.gapAnswers);
  const gaps = wardrobeGaps(owned, answers);
  function answer(category: keyof GapAnswers, value?: 'have' | 'need') {
    void save({ gapAnswers: { ...answers, [category]: value } });
  }
  return (
    <Sheet title="衣橱缺口分析" close={close}>
      <Text style={s.muted}>
        已录入 {owned.length} 件 · 含 {owned.filter((i) => /^W0[1-4]$/.test(i.id)).length}{' '}
        件测试样品
      </Text>
      {(!gaps.length || gaps.every((g) => g.answer === 'have')) && (
        <Text style={s.notice}>目前没有明显缺口，建议先用现有衣物搭配。</Text>
      )}
      {gaps.map(({ category, label, answer: status, suggestion }) => (
        <View key={category} style={[s.outline, { paddingVertical: 14, gap: 12 }]}>
          <View style={s.row}>
            <Text style={[s.label, s.flex]}>{label}尚未录入</Text>
            {status && (
              <Tap label={'重新确认' + label} onPress={() => answer(category)}>
                <Text style={s.muted}>重新确认</Text>
              </Tap>
            )}
          </View>
          {!status ? (
            <>
              <Text style={s.body}>你已经有合适的{label}了吗？</Text>
              <View style={s.row}>
                <Button title="我已经有了" onPress={() => answer(category, 'have')} />
                <Button title="确实缺少" black onPress={() => answer(category, 'need')} />
              </View>
            </>
          ) : status === 'have' ? (
            <Text style={s.body}>已确认有合适的{label}。补录后才能用于搭配。</Text>
          ) : suggestion ? (
            <>
              <Text style={s.label}>建议添置 · {suggestion.name}</Text>
              <Text style={s.body}>{suggestion.reason}</Text>
              <Text style={s.muted}>可搭配衣橱中的 {suggestion.partners.length} 件单品</Text>
              {suggestion.partners.slice(0, 3).map((item) => (
                <View key={item.id} style={s.row}>
                  <Photo item={item} width={46} height={54} />
                  <Text style={[s.flex, s.body]}>{item.name}</Text>
                  {/^W0[1-4]$/.test(item.id) && <Text style={s.badge}>{item.id}</Text>}
                </View>
              ))}
              <CopyKeyword keyword={suggestion.keyword} />
            </>
          ) : (
            <Text style={s.body}>还没有足够的搭配记录，先补录常穿的衣物再决定。</Text>
          )}
          {status === 'need' && (
            <Button small title="我已经有了" onPress={() => answer(category, 'have')} />
          )}
        </View>
      ))}
      <Button title="补录衣物" icon="plus" black onPress={add} />
      <Text style={s.muted}>确认结果仅保存在本机，不会自动新增衣物。</Text>
    </Sheet>
  );
}
