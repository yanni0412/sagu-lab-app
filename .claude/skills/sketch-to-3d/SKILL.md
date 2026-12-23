---
name: sketch-to-3d
description: Turns a hand sketch, doodle or drawing (photo or screenshot) into a rotatable 3D model built in three.js code. Use when the user attaches or describes a sketch and wants it in 3D, or says 'sketch to 3D', '스케치를 3D로', '그림을 3D로', '낙서를 입체로'. Not for 3D-printable parts or engineering CAD, and not for pixel-art slice stacking (use sprite-stacking).
---

# Sketch to 3D

## 1. Read the sketch
Look at the image. Without one, ask for it. Write down, briefly:
- what the object is, and its parts
- proportions (width : height : depth), taken from the drawing
- colours and mood
- what the drawing does not show (back, thickness, hidden sides). Mark these as guesses.

Ask only about guesses that would change the shape a lot. A second view (side or top) helps most.

## 2. Build
- Compose the object from primitives, `ExtrudeGeometry` (drawn outlines) and `LatheGeometry` (round things). See the `threejs-geometry` and `threejs-materials` skills.
- One named `Group` per part, so a part can be changed alone.
- Deliver one HTML file with orbit controls. Follow `threejs-fundamentals` and `threejs-interaction`.
- For the app under `www/`, load nothing from the network: use the local or bundled three.js.
- Export `.glb` with `GLTFExporter` only when asked.

## 3. Check against the sketch
Screenshot the model from the sketch's viewpoint, plus the side and back. Compare with the drawing, fix proportion and missing-part errors, and repeat (at most 3 rounds).

## 4. Report
Show the screenshots. List the guesses and any remaining differences.
