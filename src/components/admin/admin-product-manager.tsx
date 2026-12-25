'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Plus, Upload, Eye, EyeOff, Trash2, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatInr } from '@/lib/utils';
import {
  createProductAction,
  deleteProductAction,
  toggleProductActiveAction,
  updateVariantStockAction,
} from '@/app/admin/products/actions';
import type { CatalogCategory } from '@/lib/catalog';

export interface AdminProductRow {
  id: string;
  title: string;
  slug: string;
  fabric: string;
  hsnCode: string;
  weightGrams: number;
  priceInPaise: number;
  isActive: boolean;
  categoryName: string;
  imageUrl: string;
  variants: Array<{
    id: string;
    size: 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
    color: string;
    sku: string;
    stock: number;
  }>;
}

interface AdminProductManagerProps {
  initialProducts: AdminProductRow[];
  categories: CatalogCategory[];
}

export function AdminProductManager({ initialProducts, categories }: AdminProductManagerProps) {
  const router = useRouter();
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Create form state
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [fabric, setFabric] = useState('Pure Cotton');
  const [occasion, setOccasion] = useState('Daily & Festive');
  const [priceRupees, setPriceRupees] = useState('999');
  const [compareRupees, setCompareRupees] = useState('1499');
  const [weightGrams, setWeightGrams] = useState('350');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [color, setColor] = useState('Crimson Maroon');
  const [skuBase, setSkuBase] = useState('KK-NEW-01');
  const [stockDefault, setStockDefault] = useState('15');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);

  // Inline stock edits map: variantId -> stock string
  const [stockEdits, setStockEdits] = useState<Record<string, string>>({});

  const autoSlug = (val: string) => {
    setTitle(val);
    setSlug(
      val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
    );
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback({ type: 'error', text: 'Only JPEG, PNG, or WebP images are allowed.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback({ type: 'error', text: 'Image must be 5 MB or smaller.' });
      return;
    }

    setUploading(true);
    setFeedback(null);
    try {
      const sigRes = await fetch('/api/admin/upload-signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType: file.type, fileSizeBytes: file.size }),
      });
      const sigData = (await sigRes.json()) as {
        error?: string;
        uploadUrl: string;
        apiKey: string;
        timestamp: number;
        signature: string;
        folder: string;
        allowedFormats: string;
      };
      if (!sigRes.ok) {
        setFeedback({ type: 'error', text: sigData.error || 'Failed to get signed upload URL.' });
        return;
      }

      const form = new FormData();
      form.append('file', file);
      form.append('api_key', sigData.apiKey);
      form.append('timestamp', String(sigData.timestamp));
      form.append('signature', sigData.signature);
      form.append('folder', sigData.folder);
      form.append('allowed_formats', sigData.allowedFormats);

      const cloudRes = await fetch(sigData.uploadUrl, { method: 'POST', body: form });
      const cloudJson = (await cloudRes.json()) as { secure_url?: string; error?: { message?: string } };
      if (!cloudRes.ok || !cloudJson.secure_url) {
        setFeedback({
          type: 'error',
          text: cloudJson.error?.message || 'Cloudinary upload failed. Verify CLOUDINARY_* credentials.',
        });
        return;
      }

      setImageUrl(cloudJson.secure_url);
      setFeedback({ type: 'success', text: 'Image uploaded securely via signed Cloudinary URL.' });
    } catch {
      setFeedback({ type: 'error', text: 'Network error during signed upload.' });
    } finally {
      setUploading(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const priceInPaise = Math.round(Number(priceRupees) * 100);
    const compareAtPaise = compareRupees ? Math.round(Number(compareRupees) * 100) : null;
    const stockNum = Math.max(0, Number.parseInt(stockDefault, 10) || 0);

    const res = await createProductAction({
      title,
      slug,
      description,
      fabric,
      occasion,
      hsnCode: '6206',
      weightGrams: Number.parseInt(weightGrams, 10) || 350,
      priceInPaise,
      compareAtPaise,
      categoryId,
      imageUrl:
        imageUrl ||
        'https://images.unsplash.com/photo-1610030469983-98e550d6193c?auto=format&fit=crop&w=900&q=85',
      variants: (['S', 'M', 'L', 'XL'] as const).map((size) => ({
        size,
        color,
        sku: `${skuBase.toUpperCase()}-${size}`,
        stock: stockNum,
      })),
    });

    setSubmitting(false);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    setFeedback({ type: 'success', text: 'Product created & catalog cache revalidated!' });
    setShowCreate(false);
    setTitle('');
    setSlug('');
    setDescription('');
    setImageUrl('');
    router.refresh();
  };

  const handleSaveStock = async (variantId: string, currentStock: number) => {
    const raw = stockEdits[variantId];
    const nextStock = raw !== undefined ? Number.parseInt(raw, 10) : currentStock;
    if (Number.isNaN(nextStock) || nextStock < 0) return;

    const res = await updateVariantStockAction({ variantId, stock: nextStock });
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Stock updated & product cache revalidated.' });
      router.refresh();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleToggleActive = async (productId: string, isActive: boolean) => {
    const res = await toggleProductActiveAction({ productId, isActive: !isActive });
    if (res.ok) {
      router.refresh();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  const handleDelete = async (productId: string) => {
    const res = await deleteProductAction({ productId });
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Product removed from catalog.' });
      router.refresh();
    } else {
      setFeedback({ type: 'error', text: res.error });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-semibold">Catalog & Variant Inventory</h2>
          <p className="text-xs text-muted-foreground">
            Changes automatically trigger targeted Next.js cache tag revalidation.
          </p>
        </div>

        <Button type="button" onClick={() => setShowCreate((v) => !v)}>
          <Plus className="size-4" />
          <span>{showCreate ? 'Close Form' : 'Add New Kurti'}</span>
        </Button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-destructive/30 bg-destructive/10 text-destructive'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showCreate && (
        <Card>
          <CardHeader>
            <CardTitle>Create New Kurti Style</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateProduct} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-title">Product Title</Label>
                <Input
                  id="p-title"
                  required
                  value={title}
                  onChange={(e) => autoSlug(e.target.value)}
                  placeholder="e.g. Kalighat Handloom Cotton Kurti"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-slug">URL Slug</Label>
                <Input
                  id="p-slug"
                  required
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="kalighat-handloom-cotton-kurti"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-cat">Category</Label>
                <select
                  id="p-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="flex h-11 w-full rounded-xl border border-input bg-card px-3 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="p-price">GST-Incl. Price (₹)</Label>
                  <Input
                    id="p-price"
                    type="number"
                    min={1}
                    required
                    value={priceRupees}
                    onChange={(e) => setPriceRupees(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-compare">Compare MRP (₹)</Label>
                  <Input
                    id="p-compare"
                    type="number"
                    min={0}
                    value={compareRupees}
                    onChange={(e) => setCompareRupees(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-fabric">Fabric</Label>
                <Input id="p-fabric" required value={fabric} onChange={(e) => setFabric(e.target.value)} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="p-occasion">Occasion</Label>
                  <Input
                    id="p-occasion"
                    required
                    value={occasion}
                    onChange={(e) => setOccasion(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-weight">Weight (grams)</Label>
                  <Input
                    id="p-weight"
                    type="number"
                    min={50}
                    required
                    value={weightGrams}
                    onChange={(e) => setWeightGrams(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <div className="space-y-1.5">
                  <Label htmlFor="p-color">Color</Label>
                  <Input id="p-color" required value={color} onChange={(e) => setColor(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-sku">SKU Prefix</Label>
                  <Input id="p-sku" required value={skuBase} onChange={(e) => setSkuBase(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-stock">Initial Stock / Size</Label>
                  <Input
                    id="p-stock"
                    type="number"
                    min={0}
                    required
                    value={stockDefault}
                    onChange={(e) => setStockDefault(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="p-desc">Description</Label>
                <textarea
                  id="p-desc"
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-input bg-card p-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring/50"
                  placeholder="Describe weave, silhouette, lining, and wash care..."
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="p-img-file">Signed Media Upload (JPEG/PNG/WebP ≤ 5 MB) or Image URL</Label>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold hover:bg-secondary/80">
                    <Upload className="size-4 text-primary" />
                    <span>{uploading ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      id="p-img-file"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </label>
                  <Input
                    type="url"
                    placeholder="https://res.cloudinary.com/..."
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    aria-label="Product image URL"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : 'Save Kurti'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Existing Products List */}
      <div className="space-y-4">
        {initialProducts.map((prod) => (
          <Card key={prod.id}>
            <CardContent className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3.5">
                  <div className="relative aspect-[3/4] w-14 shrink-0 overflow-hidden rounded-lg bg-secondary">
                    <Image
                      src={prod.imageUrl}
                      alt={prod.title}
                      fill
                      sizes="56px"
                      className="object-cover"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium text-foreground">{prod.title}</h3>
                      <Badge variant={prod.isActive ? 'secondary' : 'destructive'}>
                        {prod.isActive ? 'Active' : 'Hidden'}
                      </Badge>
                      <Badge variant="outline">
                        {prod.priceInPaise <= 105_000 ? '5% GST' : '12% GST'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {prod.categoryName} · {prod.fabric} · HSN {prod.hsnCode} · {prod.weightGrams}g ·{' '}
                      <strong className="text-foreground">{formatInr(prod.priceInPaise)}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleToggleActive(prod.id, prod.isActive)}
                  >
                    {prod.isActive ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    <span>{prod.isActive ? 'Hide' : 'Publish'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleDelete(prod.id)}
                    aria-label={`Delete ${prod.title}`}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 sm:grid-cols-3 md:grid-cols-6">
                {prod.variants.map((v) => {
                  const currentVal = stockEdits[v.id] ?? String(v.stock);
                  return (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-1.5 rounded-xl border border-border bg-secondary/25 px-2.5 py-1.5"
                    >
                      <span className="text-xs font-semibold">{v.size}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          value={currentVal}
                          onChange={(e) =>
                            setStockEdits((prev) => ({ ...prev, [v.id]: e.target.value }))
                          }
                          aria-label={`Stock for ${prod.title} size ${v.size}`}
                          className="h-7 w-12 rounded-md border border-input bg-card px-1.5 text-center text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveStock(v.id, v.stock)}
                          title="Save stock"
                          aria-label={`Save stock for ${v.size}`}
                          className="inline-flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer"
                        >
                          <Check className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
