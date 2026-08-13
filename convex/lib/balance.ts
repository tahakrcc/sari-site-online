import { Doc } from '../_generated/dataModel';

// Açık artırma tekliflerinde bloke edilen tutar hariç, oyuncunun gerçekten
// harcayabileceği bakiye. Satın alma/ekspertiz/galeri/kiralama bunu kullanmalı ki
// açık artırmada söz verilen para başka yerde harcanmasın (S1 escrow bütünlüğü).
export function availableBalance(player: Doc<'players'>): number {
  return player.balance - (player.reservedBalance ?? 0);
}
