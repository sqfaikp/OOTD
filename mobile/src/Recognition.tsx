import { useState } from 'react';
import { Text, View } from 'react-native';
import { categories, type Category } from './domain';
import { setAutoIdentify, useStudio } from './store';
import { Button, s } from './ui';

export function RecognitionConsent({
  count,
  skip,
  start,
}: {
  count: number;
  skip: () => void;
  start: () => void;
}) {
  const automatic = useStudio((state) => state.autoIdentify);
  return (
    <>
      <Text style={s.body}>
        {automatic
          ? '将重新提交 ' + count + ' 张未分类照片，按量计费。若上次请求中断，请先核对用量。'
          : '开启后，本次 ' +
            count +
            ' 张及以后在衣橱或搭配主单品中选择、拍摄的照片，会压缩后自动发送给 DeepSeek 识别，按张请求、按量计费。请避开个人信息。可在「我的」关闭，仅对本机当前账号生效。'}
      </Text>
      <View style={s.row}>
        <Button title={automatic ? '返回核对' : '手动填写'} onPress={skip} />
        <Button
          black
          title={automatic ? '确认识别 ' + count + ' 张' : '开启自动识别'}
          onPress={() => {
            if (!automatic) void setAutoIdentify(true);
            start();
          }}
        />
      </View>
    </>
  );
}

export function CategoryPicker({
  value,
  change,
  disabled = false,
  expanded = false,
  label = '修改类别',
}: {
  value?: Category;
  change: (category: Category) => void;
  disabled?: boolean;
  expanded?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  if (value && !expanded && !open)
    return (
      <View style={s.row}>
        <Text style={[s.label, s.flex]}>{categories[value]}</Text>
        <Button small title={label} disabled={disabled} onPress={() => setOpen(true)} />
      </View>
    );
  return (
    <View style={s.row}>
      {(Object.keys(categories) as Category[]).map((category) => (
        <Button
          small
          key={category}
          disabled={disabled}
          black={value === category}
          title={categories[category]}
          onPress={() => {
            change(category);
            setOpen(false);
          }}
        />
      ))}
    </View>
  );
}
