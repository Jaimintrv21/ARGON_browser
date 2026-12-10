# Argon Browser `v0.6.2`

## What's New
* **Three Sidebar Appearance Modes:**
  * **Liquid Glass:** Apple-inspired glassmorphism with soft glossy textures, specular highlights, gentle ambient lighting, and live wallpaper visibility.
  * **Clean Translucent:** Minimal, modern translucent sidebar with subtle blur and zero heavy gradients or excessive reflections.
  * **Solid Color:** Clean, fully opaque dark or light sidebar surface matching the active theme (plus optional custom solid shades).
* **Comprehensive Ad Blocker, Cookie Consent Auto-Reject & Smooth YouTube Playback:**
  * Blocks website ads, pop-ups, pop-unders, redirect ads, tracking pixels, and third-party tracking cookies (`Set-Cookie` / `Cookie` stripping on tracker requests).
  * Automatically declines non-essential cookies on cookie consent popups without accepting all cookies.
  * Faster YouTube startup with media origin preconnects and non-intrusive `MutationObserver` ad skipping that restores audio and playback speed cleanly.

## Bug Fixes
* **Removed Sidebar "Theme On" Control & Color Palette:** Cleaned up the sidebar to match the minimalist reference layout without extra theme switches or color circles.
* **Removed VS Code-Style Frost Styling:** Eliminated stacked `backdrop-filter` frost layers and VS Code dark panel styling in favor of a clean, native browser appearance.
