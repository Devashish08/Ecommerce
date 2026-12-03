import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ShopContactPage from './page';
import { useShopStore } from '@/store';
import type { Shop } from '@/types';

const shop: Shop = {
  id: 'shop-1',
  name: 'Main Shop',
  slug: 'main',
  city: 'Bengaluru',
  address: 'Warehouse Road',
  pincode: '560001',
  whatsapp_number: '919876543210',
  is_active: true,
  settings: {
    pickup_hours: '10 AM - 6 PM',
  },
};

describe('shop contact page', () => {
  afterEach(() => {
    useShopStore.setState({
      currentShop: null,
      categories: [],
      isLoading: false,
      error: null,
    });
  });

  it('reflects current shop contact and pickup details', () => {
    useShopStore.setState({ currentShop: shop, categories: [] });

    render(<ShopContactPage />);

    expect(screen.getByRole('heading', { name: 'Contact Main Shop' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '+91 98765 43210' }).getAttribute('href')).toBe('tel:+919876543210');
    expect(screen.getByRole('link', { name: 'Chat on WhatsApp' }).getAttribute('href')).toBe('https://wa.me/919876543210?text=Hi%2C%20I%20need%20support%20from%20Main%20Shop');
    expect(screen.getByText('Warehouse Road, Bengaluru - 560001')).toBeTruthy();
    expect(screen.getByText('Pickup hours: 10 AM - 6 PM')).toBeTruthy();
  });
});
