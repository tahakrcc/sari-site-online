# Legacy Features: Real Estate and Second Hand 3D Procedural Generators

This directory contains the deprecated but highly advanced 3D procedural generation logic for the "Emlak" (Real Estate) and "İkinci El" (Second Hand) item listings. They were removed from the active application on 2026-08-13 to simplify the game loop to focus primarily on Vehicles.

## Files

### `ProceduralProperty.tsx`
Handles the 3D generation of Real Estate properties.
- **ApartmentView**: Generates multi-story buildings. Features dynamic hashing to calculate realistic random variations for building color, width (7-9 units), depth (7-9 units), floor count (3 to 10 floors), and procedurally placed balconies with glass railings. Also properly scales and aligns front and side windows.
- **VillaView**: Generates suburban houses with pitched roofs and optional pools. Uses dynamic width/depth scaling and calculates roof pyramid dimensions (`Math.max(width, depth) * 0.8`) and exact Y offsets so that roofs sit perfectly on top of any dimension. Aligns entrance doors and windows dynamically to the front face.
- **LandView**: Generates grassy plains with randomized tree placements.
- **InteriorView**: Generates a classic room interior with customizable floor materials (luxury tiles vs wood) and procedurally placed furniture.

### `ProceduralItem.tsx`
Handles the 3D generation of Second Hand goods (electronics, mobile phones, headphones, computers, furniture, and consoles).
- Uses a deterministic hash based on the listing title/brand to scale and color items dynamically.
- Custom models for `PhoneView`, `HeadphoneView`, `ComputerView`, `ConsoleView`, and `FurnitureView`. For example, `PhoneView` adjusts aspect ratios, edge radius, and back camera bumps depending on if the hash resembles an iPhone or an Android.

## Re-integration
To bring these features back:
1. Move the files back to `components/3d/`.
2. Add `real-estate` and `second-hand` back to the `ClassifiedSection` type in `data/classifieds.ts`.
3. Add the components back into the switch cases in `AssetCanvas.tsx`.
4. Re-enable the UI routes and buttons in the application tabs.
