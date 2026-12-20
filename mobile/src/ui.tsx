import React from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Image,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { icons } from './icons';
import { images } from './images';
import { preview, type Item } from './domain';
import { useStudio } from './store';
import { isDemo } from './service';

export const ink = '#171717',
  gray = '#676971',
  soft = '#f4f5f6',
  line = '#e7e7ea';
type IconName = keyof typeof icons;
export function Icon({
  name,
  size = 22,
  color = ink,
  fill = false,
}: {
  name: IconName;
  size?: number;
  color?: string;
  fill?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={icons[name]}
        stroke={color}
        strokeWidth={1.65}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={fill ? color : 'none'}
      />
    </Svg>
  );
}
type PressProps = {
  onPress: () => void;
  label?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};
export function Tap({ onPress, label, disabled, style, children }: PressProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.center, style, { opacity: disabled ? 0.36 : pressed ? 0.58 : 1 }]}
    >
      {children}
    </Pressable>
  );
}
export function Action({
  icon,
  label,
  onPress,
  disabled,
  active,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Tap label={label} style={{ width: 42, height: 44 }} disabled={disabled} onPress={onPress}>
      <Icon name={icon} fill={active} />
    </Tap>
  );
}
export function Button({
  title,
  icon,
  onPress,
  black,
  disabled,
  small,
}: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  black?: boolean;
  disabled?: boolean;
  small?: boolean;
}) {
  const color = black ? 'white' : ink;
  return (
    <Tap
      label={title}
      onPress={onPress}
      disabled={disabled}
      style={[
        s.row,
        s.button,
        {
          backgroundColor: black ? ink : 'white',
          borderColor: black ? ink : line,
          minHeight: small ? 40 : 48,
        },
      ]}
    >
      {icon && <Icon size={18} name={icon} color={color} />}
      <Text style={{ fontSize: small ? 13 : 14, fontWeight: '600', color }}>{title}</Text>
    </Tap>
  );
}
export function Photo({
  item,
  height = 64,
  width = '100%',
}: {
  item: Item;
  height?: number;
  width?: number | '100%';
}) {
  const src = item.uri ? { uri: item.uri } : images[item.id];
  return (
    <View
      style={[
        s.center,
        { height, width, backgroundColor: '#fafafa', borderRadius: 12, overflow: 'hidden' },
      ]}
    >
      {src ? (
        <Image accessibilityLabel={item.name} source={src} resizeMode="contain" style={s.full} />
      ) : (
        <Icon name="hanger" color={gray} size={32} />
      )}
    </View>
  );
}
function FullscreenLook({ source, close }: { source: ImageSourcePropType; close: () => void }) {
  const [fill, setFill] = React.useState(false);
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View style={viewer.canvas} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="轻点图片返回"
          onPress={close}
        >
          <Image
            source={source}
            testID="fullscreen-look"
            accessibilityLabel="穿搭大图"
            resizeMode={fill ? 'cover' : 'contain'}
            style={s.full}
          />
        </Pressable>
        <View
          pointerEvents="box-none"
          style={[
            viewer.controls,
            {
              top: insets.top + 12,
              left: insets.left + 14,
              right: insets.right + 14,
            },
          ]}
        >
          <Tap
            style={[viewer.control, viewer.mode]}
            label={fill ? '查看全图' : '铺满屏幕'}
            onPress={() => setFill(!fill)}
          >
            <Icon name={fill ? 'fit' : 'expand'} size={16} color="white" />
            <Text style={viewer.text}>{fill ? '查看全图' : '铺满屏幕'}</Text>
          </Tap>
          <Tap label="关闭全屏" style={viewer.control} onPress={close}>
            <Icon name="close" color="white" />
          </Tap>
        </View>
      </View>
    </Modal>
  );
}

const viewer = StyleSheet.create({
  // Let the page scroll vertically while the outfit pager handles horizontal swipes.
  thumbnail: {
    ...StyleSheet.absoluteFill,
    ...(Platform.OS === 'web' && { touchAction: 'pan-y' }),
  },
  canvas: { flex: 1, backgroundColor: '#080808' },
  controls: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' },
  control: { backgroundColor: 'rgba(25,25,25,0.9)', width: 44, height: 44, borderRadius: 22 },
  mode: { width: 'auto', paddingHorizontal: 15, flexDirection: 'row', gap: 7 },
  text: { fontSize: 13, fontWeight: '600', color: 'white' },
  hint: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.56)',
  },
});

export function LookPreview({
  items,
  height,
  rendered,
}: {
  items: Item[];
  height: number;
  rendered?: string;
}) {
  const model = preview(items);
  const [expanded, setExpanded] = React.useState(false);
  const source = rendered ? { uri: rendered } : model ? images[model] : undefined;
  return (
    <View style={[s.stage, { minHeight: height }]}>
      {source ? (
        <>
          <Pressable
            accessibilityLabel="全屏查看穿搭"
            accessibilityRole="button"
            style={viewer.thumbnail}
            onPress={() => setExpanded(true)}
          >
            <Image
              accessibilityLabel={rendered ? 'AI 试穿结果' : 'AI 生成测试样片'}
              testID={rendered ? 'generated-look' : 'look-' + model}
              source={source}
              resizeMode="contain"
              style={s.full}
            />
            <View pointerEvents="none" style={[s.center, viewer.hint]}>
              <Icon name="expand" size={16} color="white" />
            </View>
          </Pressable>
          {expanded && <FullscreenLook source={source} close={() => setExpanded(false)} />}
        </>
      ) : (
        <>
          {items.map((item) => (
            <View key={item.id} style={s.center}>
              {item.uri || images[item.id] ? (
                <Photo item={item} height={height / items.length - 12} />
              ) : (
                <Text style={[s.label, { textAlign: 'center' }]}>{item.name}</Text>
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}

export function Row({
  title,
  note,
  icon,
  item,
  onPress,
}: {
  title: string;
  note?: string;
  icon?: IconName;
  item?: Item;
  onPress: () => void;
}) {
  return (
    <Tap
      label={title}
      style={[s.row, { minHeight: 58, paddingVertical: 9, gap: 12 }]}
      onPress={onPress}
    >
      {icon && <Icon name={icon} />}
      {item && <Photo item={item} width={52} height={52} />}
      <View style={s.flex}>
        <Text style={s.label}>{title}</Text>
        {note && <Text style={s.muted}>{note}</Text>}
      </View>
      <Icon name="right" size={17} color={gray} />
    </Tap>
  );
}
export function Page({ children }: { children: React.ReactNode }) {
  const warning = useStudio((x) => x.warning);
  const storageWarning = useStudio((x) => x.storageWarning);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.flex}>
        {warning ? <Text style={s.notice}>{warning}</Text> : null}
        {storageWarning ? <Text style={s.notice}>{storageWarning}</Text> : null}
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: '#0006' }}
      >
        <Pressable onPress={close} style={StyleSheet.absoluteFill} />
        <View style={[s.sheet, { paddingBottom: Math.max(22, insets.bottom) }]}>
          <View style={s.row}>
            <Text style={[s.h2, s.flex]}>{title}</Text>
            <Action label="关闭" icon="close" onPress={close} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 14, paddingTop: 10, paddingBottom: 8 }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function Badge() {
  const { deepseek, seedream } = useStudio((state) => state.capabilities);
  return (
    <Text style={s.badge}>
      {isDemo ? '本地模拟' : seedream ? 'AI 试穿已启用' : deepseek ? '仅 AI 搭配' : '后端模拟'}
    </Text>
  );
}
export const s = StyleSheet.create({
  flex: { flex: 1 },
  full: { width: '100%', height: '100%' },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  page: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    backgroundColor: 'white',
    paddingHorizontal: 18,
  },
  content: { flexGrow: 1, paddingBottom: 14, gap: 14, paddingTop: 8 },
  stage: {
    flex: 1.52,
    backgroundColor: '#f7f7f6',
    borderRadius: 18,
    overflow: 'hidden',
    justifyContent: 'center',
    gap: 6,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    maxHeight: '90%',
    backgroundColor: 'white',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 64, gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: ink, letterSpacing: -0.7 },
  h2: { fontSize: 19, fontWeight: '700', color: ink },
  label: { fontSize: 15, lineHeight: 22, fontWeight: '600', color: ink },
  body: { fontSize: 14, color: ink, lineHeight: 22 },
  muted: { fontSize: 12, color: gray, lineHeight: 19 },
  button: {
    flexGrow: 1,
    flexBasis: 0,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 4,
    gap: 5,
  },
  outline: { borderWidth: 1, borderColor: line, borderRadius: 16, paddingHorizontal: 12 },
  box: { backgroundColor: soft, borderRadius: 20, padding: 16, gap: 12 },
  badge: {
    fontSize: 11,
    fontWeight: '500',
    color: '#52545b',
    backgroundColor: soft,
    borderRadius: 8,
    paddingVertical: 5,
    paddingHorizontal: 9,
    overflow: 'hidden',
  },
  field: {
    fontSize: 15,
    color: ink,
    backgroundColor: soft,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: 13,
  },
  notice: {
    fontSize: 13,
    lineHeight: 21,
    color: ink,
    padding: 12,
    backgroundColor: soft,
    borderRadius: 12,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: line },
});
