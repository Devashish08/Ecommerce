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
      category_id: 'Category is required',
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
