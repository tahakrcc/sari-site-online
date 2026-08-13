import { StyleSheet, Text, View } from 'react-native';

// Fotoğraf üzerine yatay, şeffaf tekrarlı "sarı site" filigranı (sahibinden tarzı).
export function PhotoWatermark() {
  return (
    <View pointerEvents="none" style={styles.wrap}>
      {[0, 1, 2, 3].map((row) => (
        <View key={row} style={styles.row}>
          {[0, 1, 2].map((col) => (
            <Text key={col} style={styles.text}>sarı site online</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'space-around', paddingVertical: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-around' },
  text: { color: 'rgba(255,255,255,0.28)', fontSize: 13, fontWeight: '900', letterSpacing: 1, textShadowColor: 'rgba(0,0,0,0.15)', textShadowRadius: 2 },
});
