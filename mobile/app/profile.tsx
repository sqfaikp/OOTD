import { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useStudio, save } from '../src/store';
import { Badge, Icon, Page, Row, s, Sheet } from '../src/ui';
import { Collection } from '../src/Collection';
import { ProfileEditor } from '../src/ProfileEditor';
import { describeProfile } from '../src/profile';
import { isDemo } from '../src/service';

export default function Profile() {
  const { favorites, history, preference, profile } = useStudio();
  const [panel, setPanel] = useState<'history' | 'favorites' | 'privacy' | 'prefs' | 'profile'>();
  const close = () => setPanel(undefined);
  return (
    <Page>
      <View style={s.head}>
        <Text style={[s.h1, s.flex]}>我的</Text>
        <Badge />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <View style={[s.box, s.row, { paddingVertical: 24, gap: 16 }]}>
          <Icon name="user" size={36} />
          <View>
            <Text style={s.h2}>{isDemo ? '本机访客' : '后端访客'}</Text>
            <Text style={s.muted}>无需登录即可试搭</Text>
          </View>
        </View>
        <View style={s.outline}>
          <Row
            icon="user"
            title="我的画像"
            note={describeProfile(profile) || '设置身高、体重、体型和年龄'}
            onPress={() => setPanel('profile')}
          />
          <View style={s.divider} />
          <Row
            icon="heart"
            title="我的收藏"
            note={favorites.length + ' 套 · 本机保存'}
            onPress={() => setPanel('favorites')}
          />
          <View style={s.divider} />
          <Row
            icon="history"
            title="历史对话"
            note={history.length + ' 条 · 本机保存'}
            onPress={() => setPanel('history')}
          />
          <View style={s.divider} />
          <Row
            icon="hanger"
            title="穿搭偏好"
            note={preference || '自动推荐'}
            onPress={() => setPanel('prefs')}
          />
        </View>
        <View style={s.outline}>
          <Row icon="more" title="使用与隐私" onPress={() => setPanel('privacy')} />
        </View>
        <Text style={[s.muted, { textAlign: 'center' }]}>OOTD　/　0.1.0</Text>
      </ScrollView>
      {(panel === 'history' || panel === 'favorites') && <Collection kind={panel} close={close} />}
      {panel === 'profile' && <ProfileEditor close={close} />}
      {panel === 'prefs' && (
        <Sheet title="穿搭偏好" close={close}>
          <Text style={s.muted}>未输入需求时，优先按这个风格生成灵感。</Text>
          {['', '日系休闲', '简约通勤', '复古运动'].map((p) => (
            <Row
              key={p}
              icon={p === preference ? 'check' : 'hanger'}
              title={p || '自动推荐'}
              onPress={() => {
                void save({ preference: p });
                close();
              }}
            />
          ))}
        </Sheet>
      )}
      {panel === 'privacy' && (
        <Sheet title="使用与隐私" close={close}>
          <Text style={s.body}>
            联网搜索仅用于当前一轮 DeepSeek
            对话。开启后模型可根据问题搜索公开网页，来源链接和查询时间随对话保存在本机。天气可能变化，请留意预报日期。
          </Text>
          <Text style={s.body}>
            画像保存在本机，可在「我的画像」里清除。只有确认试穿才发送已填的身高、体重、体型和年龄。识图和搭配对话不会附带画像。
          </Text>
          <Text style={s.body}>
            {isDemo
              ? '当前为离线模拟，使用关键词和预设搭配，不会联网识图、生成试穿图或调用付费服务。'
              : '访客衣橱同步编号、名称和类别。确认 DeepSeek 对话时发送本轮需求、最近六轮问答、当前搭配和相关衣物资料。确认识图或试穿后，对应参考图会发送给 DeepSeek 或火山方舟，服务按量计费。清除凭证后不能找回原访客衣橱。'}
          </Text>
          <Text style={s.body}>
            W01–W04
            为可移出的测试样品。样片和试穿图均不能用于判断实际尺码。自选照片须手动确认，只有明确保存才加入衣橱。
          </Text>
          <Text style={s.body}>
            移出衣橱后不再参与新推荐。最近 15
            条对话、收藏及关联照片和试穿图保存在本机。两份记录可分别清空。清除应用或网站数据会移除本地副本。
          </Text>
        </Sheet>
      )}
    </Page>
  );
}
