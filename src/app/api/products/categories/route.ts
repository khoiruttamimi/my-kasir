import { NextResponse } from 'next/server';
import { withAuth } from '@/server/auth/with-auth';
import { getProductCategories } from '@/server/services/product.service';
import { apiResponse } from '@/server/utils/api';

export const GET = withAuth(async () =>
  apiResponse(async () => NextResponse.json({ data: await getProductCategories() })),
);
