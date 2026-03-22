# Do You Really Need This? 🛑

A Chrome extension that intervenes before impulse purchases by showing a mindful prompt on checkout pages.

## How it works

The extension detects when you're on a checkout/cart/payment page (via URL patterns) or when you click a "Buy Now" / "Place Order" button. It then shows a full-screen overlay asking you to reconsider, with three options:

1. **Yes, I need this** — Dismisses the overlay and lets you proceed.
2. **Let me sleep on it** — Saves the URL and navigates you away. Come back tomorrow with a clear head.
3. **Nope, close this tab** — Closes the tab entirely.

## Install

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top right)
3. Click **Load unpacked**
4. Select the `extension` folder
5. Done — go try to buy something you don't need.

## Detected sites & patterns

Works on any site with URLs containing: `/checkout`, `/cart`, `/payment`, `/order`, `/purchase`, `/buy`, `/basket`, `/pay`, `/billing`, etc.

Also intercepts clicks on buttons with text like "Place Order", "Buy Now", "Complete Purchase", "Pay Now", "Proceed to Checkout", etc.

## Customization

Edit the `CHECKOUT_PATTERNS` and `BUTTON_PATTERNS` arrays in `content.js` to add or remove detection rules for specific sites.
