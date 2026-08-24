import { StyleSheet, Pressable } from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";
import { useState } from "react";

import { AppIcon } from "@/components/ui/AppIcon";
import { colors } from "@/constants/theme";
import { usePublicProfile, useToggleFollowMutation } from "@/hooks/api";
import { notifyActionError } from "@/lib/errors";
import { confirmFollowToggle } from "@/lib/followConfirm";

// İlan sahibinin yanında takip et / takip ediliyor rozeti. Sistem hesabı veya
// kendi ilanında görünmez.
export function FollowButton({ playerId }: { playerId?: string }) {
  const valid = Boolean(playerId && !playerId.startsWith("system-"));
  const profile = usePublicProfile(valid ? playerId : undefined);
  const toggleFollow = useToggleFollowMutation();
  const [busy, setBusy] = useState(false);
  if (!valid || !profile || profile.isSelf) return null;
  const following = profile.isFollowing;
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await toggleFollow({ targetPlayerId: playerId as any });
    } catch (error) {
      notifyActionError("Takip işlemi başarısız", error);
    } finally {
      setBusy(false);
    }
  };
  // Takip ederken doğrudan; takipten çıkarken onay ister.
  const toggle = () => confirmFollowToggle(following, profile.displayName, () => void run());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy }}
      accessibilityLabel={following ? "Takibi bırak" : "Takip et"}
      disabled={busy}
      onPress={toggle}
      style={[
        styles.button,
        following && styles.followingButton,
        busy && styles.busy,
      ]}
    >
      <AppIcon
        name={following ? "verified" : "add"}
        size={13}
        color={following ? colors.brandBlue : colors.surface}
      />
      <Text style={[styles.text, following && styles.followingText]}>
        {following ? "Takip Ediliyor" : "Takip Et"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    height: 30,
    backgroundColor: colors.brandBlue,
  },
  followingButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandBlue,
  },
  text: { color: colors.surface, fontSize: 8, fontWeight: "900" },
  followingText: { color: colors.brandBlue },
  busy: { opacity: 0.5 },
});
