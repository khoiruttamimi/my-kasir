import { UserRole } from '@/models/user';
import { ShopOutlined, ShoppingCartOutlined, ShoppingOutlined, TeamOutlined } from '@ant-design/icons';

export const getMenus = (isHaveAccess: (role: UserRole) => boolean) => {
  const menus = [
    {
      key: '/dashboard/cashier',
      icon: <ShopOutlined />,
      label: 'Kasir',
      roles: ['admin', 'cashier', 'guest'],
    },
    {
      key: '/dashboard/products',
      icon: <ShoppingOutlined />,
      label: 'Products',
      roles: ['admin', 'cashier', 'guest'],
    },
    {
      key: '/dashboard/transactions',
      icon: <ShoppingCartOutlined />,
      label: 'Transactions',
      roles: ['admin', 'cashier', 'guest'],
    },
    {
      key: '/dashboard/users',
      icon: <TeamOutlined />,
      label: 'Users',
      roles: ['admin', 'guest'],
    },
  ];

  return menus.filter((menu) => menu.roles.some((role) => isHaveAccess(role as UserRole)));
};
