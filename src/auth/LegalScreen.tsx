import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../constants/ghostTheme';
import { A } from './authTheme';

export type LegalDocument = 'terms' | 'privacy';

const documents = {
  terms: {
    title: 'Terms of Use',
    paragraphs: [
      'Ghost Racer is a work in progress. Use it lawfully and responsibly, keep your account secure, and only share routes or content you have permission to share. Location, timing, and race results can be incomplete or inaccurate. Stay aware of your surroundings and follow local safety rules; this app is not an emergency or navigation service.',
      'The app is provided during development and may contain errors, change, or be unavailable. Features and these Terms may change as the project evolves. By creating an account or using Ghost Racer, you agree to the current Terms. If you do not agree, stop using the app.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    paragraphs: [
      'Depending on the features you use, Ghost Racer processes account details such as your username and email or Google sign-in information, route and run data including location points, friend and challenge activity, and a push notification token if you enable notifications. We use this information to provide and improve accounts, routes, races, challenges, and notifications.',
      'Some information is stored on your device and some is processed by Ghost Racer’s servers and service providers that help operate the app. Routes and activity you choose to share may be visible to friends or other users according to the app’s sharing settings. You can manage location and notification permissions in your device settings and request account deletion through the app.',
      'Ghost Racer is still in development, so its features and data practices may change. This draft may be updated as the project evolves.',
    ],
  },
} satisfies Record<LegalDocument, { title: string; paragraphs: string[] }>;

export default function LegalScreen({ document, onBack }: { document: LegalDocument; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const content = documents[document];

  return (
    <View style={s.root}>
      <ScrollView contentContainerStyle={[s.content, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 24) }]}>
        <Pressable style={s.back} onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={22} color={A.ink} />
        </Pressable>
        <Text style={s.eyebrow}>DEVELOPMENT DRAFT</Text>
        <Text style={s.title}>{content.title}</Text>
        {content.paragraphs.map((paragraph, index) => <Text key={index} style={s.body}>{paragraph}</Text>)}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, gap: 18 },
  back: { alignSelf: 'flex-start', paddingVertical: 8 },
  eyebrow: { color: A.maroon, fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  title: { color: A.ink, fontSize: 32, lineHeight: 38, fontWeight: '800' },
  body: { color: A.ink, fontSize: 15, lineHeight: 23 },
});
