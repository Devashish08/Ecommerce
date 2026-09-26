import { describe, expect, it } from 'vitest';
import { validateProductFormData, type ProductFormData } from './ProductForm';

const validProductForm: ProductFormData = {
  name: 'Widget',
  slug: 'widget',
  description: '',
  attributes: '',
  price: '100.00',
  compare_price: '',
  stock: '10',
  category_id: 'category-1',
  images: [],
  is_active: true,
  low_stock_threshold: '5',
  sku: '',
  hide_when_out_of_stock: false,
};

describe('validateProductFormData', () => {
  it('accepts a valid product form', () => {
    expect(validateProductFormData(validProductForm)).toEqual({});
  });

  it('rejects missing required fields and invalid numbers', () => {
    expect(validateProductFormData({
      ...validProductForm,
      name: '',
      slug: 'Bad Slug!',
      price: '-1',
      stock: '',
      category_id: '',
    })).toEqual({
      name: 'Name is required',
      slug: 'Slug can only contain lowercase letters, numbers, and hyphens',
      price: 'Valid price is required',
      stock: 'Valid stock quantity is required',
    });
  });

  it('matches backend price, compare-price, and optional-category rules', () => {
    expect(validateProductFormData({
      ...validProductForm,
      category_id: '',
    })).toEqual({});

    expect(validateProductFormData({
      ...validProductForm,
      price: '0',
      compare_price: '0',
      category_id: '',
    })).toEqual({ price: 'Price must be greater than zero' });

    expect(validateProductFormData({
      ...validProductForm,
      price: '100',
      compare_price: '99.99',
      category_id: '',
    })).toEqual({ compare_price: 'Compare price must be at least the selling price' });
  });

  it('requires a positive low-stock threshold instead of silently replacing zero', () => {
    expect(validateProductFormData({
      ...validProductForm,
      low_stock_threshold: '0',
    })).toEqual({
      low_stock_threshold: 'Low-stock threshold must be at least 1',
    });

    expect(validateProductFormData({
      ...validProductForm,
      low_stock_threshold: '1.5',
    })).toEqual({
      low_stock_threshold: 'Low-stock threshold must be at least 1',
    });
  });

  it('rejects invalid attributes JSON', () => {
    expect(validateProductFormData({
      ...validProductForm,
      attributes: '["warranty"]',
    })).toEqual({
      attributes: 'Attributes must be a valid JSON object',
    });
  });
});
