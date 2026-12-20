import { GapAnalysis } from '../src/WardrobeInsights';
import { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { router } from 'expo-router';
import { categories, type Item } from '../src/domain';
import { usePhoto, Detail } from '../src/photos';
import { Action, Button, Page, Photo, Row, Tap, s, soft, ink } from '../src/ui';
import { remote } from '../src/service';
import { selectMain, useStudio, refreshWardrobe } from '../src/store';

export default function Wardrobe() {
  const syncing = useStudio((s) => s.syncing);
  const owned = useStudio((s) => s.owned);
  const [filter, setFilter] = useState('all');
  const [detail, setDetail] = useState<Item>();
  const [analysis, setAnalysis] = useState(false);
  const photos = usePhoto('closet');
  const list = owned.filter((x) => filter === 'all' || x.category === filter);
  return (
    <Page>
      <View style={s.head}>
        <Text style={[s.h1, s.flex]}>我的衣橱</Text>
        <Text style={s.muted}>{owned.length} 件</Text>
        {remote && (
          <Tap onPress={refreshWardrobe} disabled={syncing} style={{ padding: 8 }}>
            <Text style={s.body}>{syncing ? '同步中' : '刷新'}</Text>
          </Tap>
        )}
        <Action
          icon="plus"
          label="添加衣物"
          onPress={() => {
            setFilter('all');
            photos.open();
          }}
        />
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={[s.box, { paddingVertical: 2 }]}>
          <Row
            title="衣橱缺口分析"
            icon="star"
            note="查看哪些类别还没录入"
            onPress={() => setAnalysis(true)}
          />
        </View>
        <View style={[s.row, { gap: 4 }]}>
          {Object.entries({ all: '全部', ...categories }).map(([key, title]) => (
            <Tap
              key={key}
              onPress={() => setFilter(key)}
              style={[
                s.flex,
                { minHeight: 38, borderRadius: 20, backgroundColor: filter === key ? ink : soft },
              ]}
            >
              <Text style={{ color: key === filter ? 'white' : ink, fontSize: 13 }}>{title}</Text>
            </Tap>
          ))}
        </View>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            rowGap: 18,
          }}
        >
          {list.map((item) => (
            <Tap
              key={item.id}
              label={item.name}
              onPress={() => setDetail(item)}
              style={{ width: '48%', alignItems: 'stretch', gap: 4 }}
            >
              <Photo item={item} height={173} />
              <Text style={s.label}>{item.name}</Text>
              <Text style={s.muted}>
                {/^W0[1-4]$/.test(item.id)
                  ? item.id + ' · 测试样品'
                  : remote
                    ? '后端录入'
                    : '本机录入'}
              </Text>
            </Tap>
          ))}
        </View>
        {!list.length && <Text style={s.notice}>还未录入相关衣物。</Text>}
        <Button
          icon="plus"
          title="添加衣物"
          onPress={() => {
            setFilter('all');
            photos.open();
          }}
        />
      </ScrollView>
      {photos.sheet}
      {detail && (
        <Detail
          item={detail}
          closet
          close={() => setDetail(undefined)}
          onUse={() => {
            selectMain(detail);
            setDetail(undefined);
            router.navigate('/');
          }}
        />
      )}
      {analysis && (
        <GapAnalysis
          close={() => setAnalysis(false)}
          add={() => {
            setAnalysis(false);
            setFilter('all');
            photos.open();
          }}
        />
      )}
    </Page>
  );
}
