// Live mode sign-in: phone number → 6-digit SMS code → your name (first time only).
// The same flow and number rules as the web app; the backend is Supabase Auth (phone OTP).
import React, { useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { friendlyError } from "../backend/api.ts";
import type { Live } from "../backend/useLive.ts";
import { PRIVACY_URL, TERMS_URL } from "../legal.ts";
import { normalisePhone, otpDigits, PHONE_RULES } from "../phone.ts";
import { palette } from "../theme.ts";

type Step = "phone" | "code";

export function SignIn({ live }: { live: Live }) {
  const [step, setStep] = useState<Step>("phone");
  const [country, setCountry] = useState("+233");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const info = normalisePhone(country, phone);
  const needsName = live.status === "signedIn" && !live.profile?.name;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () => {
    if (!info.ok) {
      setError(info.error);
      return;
    }
    void run(async () => {
      await live.sendCode(info.e164);
      setStep("code");
      setCode("");
      setNotice(`We sent a 6-digit code to ${info.display}.`);
    });
  };

  const verify = (value = code) => {
    if (value.length !== 6) {
      setError("Enter the 6-digit code from the text message.");
      return;
    }
    void run(() => live.verifyCode(info.e164, value));
  };

  const onCode = (text: string) => {
    const digits = otpDigits(text).join("");
    setCode(digits);
    if (digits.length === 6 && !busy) verify(digits);
  };

  const saveName = () => {
    if (!name.trim()) {
      setError("Enter your name.");
      return;
    }
    void run(() => live.saveProfile({ name }));
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Image source={require("../../assets/benbax-logo.png")} resizeMode="contain" style={styles.logo} accessibilityLabel="Benbax logo" />
        <Text style={styles.title} accessibilityRole="header">
          {needsName ? "What should people call you?" : "Welcome to BBchat"}
        </Text>

        {needsName ? (
          <>
            <Text style={styles.subtitle}>Your name is shown to the people you chat with.</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              accessibilityLabel="Your name"
              placeholderTextColor="#94A09A"
              style={styles.input}
              maxLength={40}
              autoFocus
              textContentType="name"
              autoComplete="name"
              onSubmitEditing={saveName}
              returnKeyType="done"
            />
            <Button label={busy ? "Saving…" : "Continue"} onPress={saveName} disabled={busy} />
          </>
        ) : step === "phone" ? (
          <>
            <Text style={styles.subtitle}>Sign in with your phone number. We’ll text you a 6-digit code.</Text>
            <View style={styles.countries} accessibilityRole="radiogroup" accessibilityLabel="Country">
              {Object.entries(PHONE_RULES).map(([cc, rule]) => (
                <Pressable
                  key={cc}
                  onPress={() => setCountry(cc)}
                  style={[styles.country, country === cc && styles.countrySelected]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: country === cc }}
                  accessibilityLabel={`${rule.name} ${cc}`}
                >
                  <Text style={[styles.countryText, country === cc && styles.countryTextSelected]}>
                    {rule.name} {cc}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.phoneRow}>
              <Text style={styles.phonePrefix}>{country}</Text>
              <TextInput
                value={phone}
                onChangeText={(t) => {
                  setPhone(t);
                  setError(null);
                }}
                placeholder={PHONE_RULES[country]?.example ?? "Phone number"}
                accessibilityLabel="Phone number"
                placeholderTextColor="#94A09A"
                style={[styles.input, styles.phoneInput]}
                keyboardType="phone-pad"
                textContentType="telephoneNumber"
                autoComplete="tel"
                onSubmitEditing={sendCode}
                returnKeyType="send"
              />
            </View>
            {info.ok && <Text style={styles.hint}>We’ll text {info.display}</Text>}
            <Button label={busy ? "Sending…" : "Send code"} onPress={sendCode} disabled={busy || !phone.trim()} />
            <Text style={styles.legal}>
              By continuing you agree to BBchat’s{" "}
              <Text style={styles.legalLink} accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL)}>
                Terms of use
              </Text>{" "}
              and{" "}
              <Text style={styles.legalLink} accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}>
                Privacy policy
              </Text>
              .
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.subtitle}>{notice}</Text>
            <TextInput
              value={code}
              onChangeText={onCode}
              placeholder="6-digit code"
              accessibilityLabel="6-digit code"
              placeholderTextColor="#94A09A"
              style={[styles.input, styles.codeInput]}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={6}
              autoFocus
              onSubmitEditing={() => verify()}
            />
            <Button label={busy ? "Checking…" : "Verify"} onPress={() => verify()} disabled={busy} />
            <View style={styles.links}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setStep("phone");
                  setError(null);
                }}
              >
                <Text style={styles.link}>Change number</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={sendCode} disabled={busy}>
                <Text style={styles.link}>Send a new code</Text>
              </Pressable>
            </View>
          </>
        )}

        {busy && <ActivityIndicator color={palette.deepGreen} style={styles.spinner} />}
        {error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Button({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[styles.button, disabled && styles.buttonDisabled]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

/** Shown while the saved sign-in is checked. */
export function Connecting() {
  return (
    <View style={[styles.screen, styles.centred]}>
      <Image source={require("../../assets/benbax-logo.png")} resizeMode="contain" style={styles.logo} accessibilityLabel="Benbax logo" />
      <ActivityIndicator color={palette.deepGreen} />
      <Text style={styles.hint}>Connecting to BBchat…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, width: "100%", maxWidth: 520, backgroundColor: "#FFFAEC" },
  centred: { alignItems: "center", justifyContent: "center", gap: 12 },
  content: { padding: 26, paddingTop: 48 },
  logo: { width: 72, height: 72, alignSelf: "center", marginBottom: 18 },
  title: { color: palette.ink, fontSize: 26, fontWeight: "800", textAlign: "center", letterSpacing: -0.6 },
  subtitle: { color: palette.muted, fontSize: 14, lineHeight: 20, textAlign: "center", marginTop: 10, marginBottom: 22 },
  countries: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14, justifyContent: "center" },
  country: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.canvas },
  countrySelected: { backgroundColor: palette.deepGreen, borderColor: palette.deepGreen },
  countryText: { color: palette.muted, fontSize: 12, fontWeight: "700" },
  countryTextSelected: { color: palette.white },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  phonePrefix: { color: palette.ink, fontSize: 17, fontWeight: "700" },
  input: { height: 52, borderRadius: 15, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.line, paddingHorizontal: 15, fontSize: 17, color: palette.ink },
  phoneInput: { flex: 1 },
  codeInput: { textAlign: "center", letterSpacing: 8, fontSize: 22 },
  hint: { color: palette.muted, fontSize: 13, marginTop: 10, textAlign: "center" },
  button: { marginTop: 18, height: 52, borderRadius: 16, backgroundColor: palette.deepGreen, alignItems: "center", justifyContent: "center" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: palette.white, fontSize: 16, fontWeight: "800" },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: 18 },
  link: { color: palette.deepGreen, fontSize: 14, fontWeight: "700" },
  legal: { color: palette.muted, fontSize: 12, lineHeight: 18, marginTop: 14, textAlign: "center" },
  legalLink: { color: palette.deepGreen, fontWeight: "700", textDecorationLine: "underline" },
  spinner: { marginTop: 16 },
  error: { color: palette.danger, fontSize: 14, marginTop: 14, textAlign: "center" },
});
