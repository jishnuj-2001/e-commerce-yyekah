# Yyekah Storefront UI

Modern e-commerce storefront built with Next.js 14, TypeScript, and Tailwind CSS.

## Features

- ✅ Home page with hero section and featured products
- ✅ Product listing page with loading states
- ✅ Product detail page with size selection and stock indicators
- ✅ Shopping cart with quantity management
- ✅ Checkout flow with address form
- ✅ Order success page
- ✅ Account page (profile and orders)
- ✅ Responsive design for mobile and desktop
- ✅ Proper loaders and skeleton states
- ✅ Zustand for state management

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS
- **State Management**: Zustand
- **Icons**: Heroicons (via inline SVG)

## Getting Started

### Install Dependencies

```bash
npm install
```

### Run Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the storefront.

### Build for Production

```bash
npm run build
npm start
```

## Project Structure

```
storefront-ui/
├── app/                    # Next.js app directory
│   ├── account/           # Account page
│   ├── cart/              # Shopping cart
│   ├── checkout/          # Checkout flow
│   ├── order-success/     # Order confirmation
│   ├── product/[id]/      # Product detail pages
│   ├── shop/              # Product listing
│   ├── layout.tsx         # Root layout
│   ├── page.tsx           # Home page
│   └── globals.css        # Global styles
├── components/            # React components
│   ├── header.tsx         # Navigation header
│   ├── footer.tsx         # Footer
│   ├── loader.tsx         # Loading spinner
│   ├── product-card.tsx   # Product card
│   └── product-card-skeleton.tsx
├── store/                 # Zustand stores
│   └── cart.ts           # Cart state management
├── lib/                   # Utilities
│   └── mock-data.ts      # Mock product data
├── types/                 # TypeScript types
│   └── index.ts          # Shared types
└── public/
    └── assets/
        └── logo.png      # Yyekah logo
```

## Key Features

### Product Model
- Each color is a separate product
- Only size variants: S, M, L, XL, XXL
- Stock tracking per size
- Low stock indicators (≤3 items)
- Out of stock handling

### Shopping Cart
- Add/remove items
- Update quantities
- Persistent state with Zustand
- Real-time cart count in header
- Free shipping on orders ≥ ₹999

### Checkout
- Address form validation
- Order summary
- Loading states during submission
- Order confirmation page

### User Experience
- Skeleton loaders for all async operations
- Responsive design (mobile-first)
- Clean, minimal UI matching design system
- Smooth transitions and hover states

## Mock Data

Currently using mock product data from `lib/mock-data.ts`. This will be replaced with real API calls once the backend is ready.

## Next Steps

1. Integrate with backend API (AWS Lambda + API Gateway)
2. Implement Cognito authentication
3. Connect to real product database
4. Add Razorpay payment integration
5. Implement image uploads to S3
6. Add search functionality
7. Add filtering and sorting

## Environment Variables

Create a `.env.local` file:

```env
NEXT_PUBLIC_API_URL=http://localhost:4000/api
NEXT_PUBLIC_STOREFRONT_TEST_AUTH=true
NEXT_PUBLIC_COGNITO_REGION=ap-south-1
NEXT_PUBLIC_COGNITO_CUSTOMER_POOL_ID=
NEXT_PUBLIC_COGNITO_CLIENT_ID=
# When STOREFRONT_TEST_AUTH=false — Cognito passwordless email OTP
```
