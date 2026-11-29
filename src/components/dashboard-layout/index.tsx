'use client';

import React, { useEffect, useState } from 'react';
import { LogoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined, UserOutlined } from '@ant-design/icons';
import { App, Avatar, Button, Dropdown, Grid, Layout, Menu, Space, theme } from 'antd';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { useRoleChecking } from '@/hooks/use-auth';
import { getMenus } from './util';
import { Text } from '../antd-wrapper';
import { DashboardCashierContext } from './cashier-context';
import styles from './styles.module.scss';

const { Header, Sider, Content } = Layout;
const SIDER_WIDTH = 230;
const SIDER_COLLAPSED_WIDTH = 80;
const HEADER_HEIGHT = 64;
const PADDING_CONTENT = 12;

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const { data: session } = useSession();
  const { modal } = App.useApp();
  const isHaveAccess = useRoleChecking();

  const router = useRouter();
  const pathname = usePathname();
  const layout = Grid.useBreakpoint();
  const isCashier = pathname === '/dashboard/cashier';
  const isMobile = layout.xs === true;
  const active = isCashier && focusMode;
  const collapsed = isMobile ? !mobileSidebarOpen : desktopSidebarCollapsed;
  const showSidebar = !active && (!collapsed || layout.lg === true);
  const {
    token: { colorBgContainer, borderRadiusLG },
  } = theme.useToken();

  useEffect(() => {
    if (!isCashier) setFocusMode(false);
  }, [isCashier]);

  const handleLogout = () => {
    modal.confirm({
      title: 'Logout',
      content: 'Are you sure you want to logout?',
      okText: 'Logout',
      okButtonProps: { danger: true, icon: <LogoutOutlined /> },
      cancelText: 'Cancel',
      onOk: async () => {
        await signOut({ redirectTo: '/auth/login' });
      },
    });
  };

  return (
    <Layout className={styles.shell} hasSider={showSidebar && !isMobile}>
      {showSidebar && (
        <Sider
          className={styles.sidebar}
          data-mobile-open={mobileSidebarOpen}
          trigger={null}
          collapsible
          collapsed={collapsed}
          breakpoint="lg"
          width={SIDER_WIDTH}
          collapsedWidth={layout.lg ? SIDER_COLLAPSED_WIDTH : 0}
        >
          <div style={{ height: HEADER_HEIGHT, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Image
              src={collapsed ? '/logo/logo_icon.png' : '/logo/logo_text.png'}
              alt="logo"
              width={1024}
              height={1024}
              sizes={`${collapsed ? SIDER_COLLAPSED_WIDTH : SIDER_WIDTH}px`}
              loading="eager"
              style={{ margin: '12px 0', height: 48, width: '70%', objectFit: 'cover' }}
            />
          </div>
          <Menu
            className={styles.sidebarMenu}
            mode="inline"
            selectedKeys={[pathname]}
            items={getMenus(isHaveAccess)}
            onClick={({ key }) => {
              if (isMobile) setMobileSidebarOpen(false);
              router.push(key);
            }}
          />
        </Sider>
      )}
      <Layout className={styles.main}>
        {!active && (
          <Header style={{ padding: 0, background: colorBgContainer, height: HEADER_HEIGHT }} className="flex-between">
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              aria-label={collapsed ? 'Buka sidebar' : 'Tutup sidebar'}
              aria-expanded={!collapsed}
              onClick={() => {
                if (isMobile) setMobileSidebarOpen((open) => !open);
                else setDesktopSidebarCollapsed((current) => !current);
              }}
              style={{ fontSize: 16, width: 64, height: '100%' }}
            />
            <Space className="pr-16" size={14} align="center">
              <div className="flex-column items-end">
                <Text strong style={{ lineHeight: 1.2 }}>
                  {session?.user.name}
                </Text>
                <Text type="secondary" style={{ lineHeight: 1.2 }}>
                  {session?.user.role}
                </Text>
              </div>
              <Dropdown
                trigger={['click', 'hover']}
                menu={{
                  items: [
                    {
                      key: 'Logout',
                      label: 'Logout',
                      icon: <LogoutOutlined />,
                      onClick: handleLogout,
                    },
                  ],
                }}
              >
                <Avatar icon={<UserOutlined />} />
              </Dropdown>
            </Space>
          </Header>
        )}
        <Content
          className={isCashier ? styles.cashierContent : undefined}
          style={
            isCashier
              ? undefined
              : {
                  height: `calc(100vh - ${HEADER_HEIGHT + 2 * PADDING_CONTENT}px)`,
                  overflow: 'auto',
                  padding: PADDING_CONTENT,
                }
          }
        >
          <div
            className={isCashier ? styles.cashierPanel : undefined}
            style={
              isCashier
                ? undefined
                : {
                    padding: 24,
                    background: colorBgContainer,
                    borderRadius: borderRadiusLG,
                    minHeight: `calc(100vh - ${HEADER_HEIGHT + 2 * PADDING_CONTENT}px)`,
                    minWidth: '100%',
                    width: 'fit-content',
                    transition: 'all 0.2s',
                  }
            }
          >
            <DashboardCashierContext.Provider
              value={
                isCashier
                  ? {
                      userName: session?.user.name,
                      focusMode: active,
                      toggleFocusMode: () => setFocusMode((previous) => !previous),
                    }
                  : null
              }
            >
              {children}
            </DashboardCashierContext.Provider>
          </div>
        </Content>
      </Layout>
    </Layout>
  );
}
