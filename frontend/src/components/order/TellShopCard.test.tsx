import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TellShopCard } from './TellShopCard';
import { useShopStore } from '@/store';
import type { Shop } from '@/types';

const shop: Shop = { id: 'shop-1', name: 'Green Grocery', slug: 'main', is_active: true, whatsapp_number: '919876543210', settings: {} };
const order = { order_number: '000042', total: 6500, delivery_method: 'pickup' as const };
const link = () => screen.queryByRole('link', { name: 'Send message' });
const sentText = () => decodeURIComponent(link()!.getAttribute('href')!.split('?text=')[1]);

describe('TellShopCard', () => {
  afterEach(() => {
    cleanup();
    useShopStore.setState({ currentShop: null, categories: [] });
  });

  it('opens WhatsApp to the shop with the order number, the total and how the order is received', () => {
    useShopStore.setState({ currentShop: shop, categories: [] });
    render(<TellShopCard order={order} />);

    expect(screen.getByRole('heading', { name: 'Tell the shop on WhatsApp' })).toBeTruthy();
    expect(link()!.getAttribute('href')!.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(sentText()).toBe('Hello Green Grocery, I placed order 000042 for ₹65. I will collect it from the shop.');
  });

  it('asks for delivery in the message of a delivery order', () => {
    useShopStore.setState({ currentShop: shop, categories: [] });
    render(<TellShopCard order={{ ...order, delivery_method: 'delivery' }} />);

    expect(sentText()).toBe('Hello Green Grocery, I placed order 000042 for ₹65. Please deliver it.');
  });

  it.each([undefined, '', '12345'])('shows nothing for a shop with the WhatsApp number %j', (whatsapp_number) => {
    useShopStore.setState({ currentShop: { ...shop, whatsapp_number }, categories: [] });
    render(<TellShopCard order={order} />);

    expect(link()).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });
});
