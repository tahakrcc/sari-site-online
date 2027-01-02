package tr.sari;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static tr.sari.Market.*;

class MarketTest {
    @Test void minimumPrice() { price(1); }
    @Test void maximumPrice() { price(100_000_000); }
    @Test void negativePrice() { assertThrows(IllegalArgumentException.class,()->price(-1)); }
    @Test void freeListing() { assertThrows(IllegalArgumentException.class,()->price(0)); }
    @Test void excessivePrice() { assertThrows(IllegalArgumentException.class,()->price(100_000_001)); }
    @Test void absentPrice() { assertThrows(IllegalArgumentException.class,()->price(null)); }
    @Test void emptyListing() { assertThrows(IllegalArgumentException.class,()->validate((Listing)null)); }
    @Test void absentVehicle() { assertThrows(IllegalArgumentException.class,()->validate(new Listing(null,1))); }
    @Test void vehicleCodeLength() { validate(new Listing("X".repeat(64),1)); }
    @Test void invalidVehicleSymbol() { assertThrows(IllegalArgumentException.class,()->validate(new Listing("a b",10))); }
    @Test void vehicleCodePunctuation() { validate(new Listing("A-3_x",500)); }
    @Test void noOffer() { assertThrows(IllegalArgumentException.class,()->validate((Offer)null)); }
    @Test void missingListingId() { assertThrows(IllegalArgumentException.class,()->validate(new Offer(null,"u",20))); }
    @Test void zeroListingId() { assertThrows(IllegalArgumentException.class,()->validate(new Offer(0L,"u",20))); }
    @Test void blankBuyer() { assertThrows(IllegalArgumentException.class,()->validate(new Offer(1L," ",50))); }
    @Test void missingBuyer() { assertThrows(IllegalArgumentException.class,()->validate(new Offer(1L,null,1))); }
    @Test void offerNeedsAmount() { assertThrows(IllegalArgumentException.class,()->validate(new Offer(1L,"u",null))); }
    @Test void validOffer() { validate(new Offer(1L,"demo-0",5)); }
    @Test void missingNote() { assertThrows(IllegalArgumentException.class,()->note(null)); }
    @Test void absentModule() { assertThrows(IllegalArgumentException.class,()->note(new Note(null,"test"))); }
    @Test void unknownModule() { assertThrows(IllegalArgumentException.class,()->note(new Note("login","x"))); }
    @Test void absentInput() { assertThrows(IllegalArgumentException.class,()->note(new Note("broadcast",null))); }
    @Test void emptyMessage() { assertThrows(IllegalArgumentException.class,()->note(new Note("broadcast","  "))); }
    @Test void longMessage() { assertThrows(IllegalArgumentException.class,()->note(new Note("broadcast","x".repeat(121)))); }
    @Test void trimsMessage() { assertEquals("announcements: Merhaba",note(new Note("announcements"," Merhaba "))); }
}
