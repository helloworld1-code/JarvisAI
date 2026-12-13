import { FolderKanban, Library, Search } from 'lucide-react-native';
import { type ComponentRef, type RefObject } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AccountMenu } from '@/components/account-menu';
import type { Workspace } from '@/lib/chat-history';

import { ChatList, type SidebarChat } from './chat-list';
import { NewChatButton } from './new-chat-button';
import { ProjectHeader } from './project-header';
import { ProjectList, type SidebarProject } from './project-list';
import { SidebarHeader, type SidebarHistory } from './sidebar-header';
import { shortcutLabel } from './sidebar-metrics';
import { SidebarNavItem } from './sidebar-nav-item';
import { SidebarSearch } from './sidebar-search';

export type SidebarProps = {
  /** in the phone drawer the collapse button closes the drawer */
  drawer?: boolean;
  onCollapse: () => void;
  history: SidebarHistory;
  workspace: Workspace;
  onWorkspace: (next: Workspace) => void;
  onNewChat: () => void;

  search: {
    open: boolean;
    query: string;
    onToggle: () => void;
    onQuery: (text: string) => void;
    inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  };
  onLibrary: () => void;

  projects: {
    /** the Projects page is showing instead of the chats */
    shown: boolean;
    onToggle: () => void;
    list: SidebarProject[];
    active: SidebarProject | null;
    chatCount: (projectId: string) => number;
    onOpen: (projectId: string) => void;
    onEdit: (project: SidebarProject) => void;
    onNew: () => void;
    /** a new chat in the open project */
    onNewChatInProject: () => void;
  };

  chats: {
    /** narrowed by the search */
    list: SidebarChat[];
    total: number;
    activeId: string | null;
    menuOpenId: string | null;
    showAll: boolean;
    onToggleShowAll: () => void;
    collapsed: boolean;
    onToggleCollapsed: () => void;
    onOpen: (chat: SidebarChat) => void;
    onMenu: (chat: SidebarChat) => void;
  };

  /** called before the account menu leaves the screen (closes the phone drawer) */
  onNavigate?: () => void;
  /** the macOS desktop app: the header row leaves room for the window buttons and moves the window */
  windowButtons?: boolean;
};

/**
 * The open sidebar (and the phone drawer), top to bottom: the header row (collapse, back, forward · Chat / Code), New
 * chat, Search, Projects and Library, then the list that scrolls (Recents, a project's chats, or your projects), and the
 * account row at the bottom.
 */
export function Sidebar({
  drawer = false,
  onCollapse,
  history,
  workspace,
  onWorkspace,
  onNewChat,
  search,
  onLibrary,
  projects,
  chats,
  onNavigate,
  windowButtons = false,
}: SidebarProps) {
  const searching = search.query.trim().length > 0;
  const active = projects.active;
  return (
    <View role="navigation" aria-label="Sidebar" style={styles.wrap}>
      <SidebarHeader
        drawer={drawer}
        onCollapse={onCollapse}
        history={history}
        workspace={workspace}
        onWorkspace={onWorkspace}
        windowButtons={windowButtons}
      />

      <View style={styles.top}>
        <NewChatButton label={workspace === 'code' ? 'New code chat' : 'New chat'} onPress={onNewChat} />
        <View style={styles.nav}>
          <SidebarNavItem label="Search" icon={Search} hint={shortcutLabel('K')} selected={search.open || searching} onPress={search.onToggle} />
          <SidebarNavItem label="Projects" icon={FolderKanban} selected={projects.shown} onPress={projects.onToggle} />
          <SidebarNavItem label="Library" icon={Library} onPress={onLibrary} />
        </View>
        {search.open || searching ? <SidebarSearch value={search.query} onChange={search.onQuery} inputRef={search.inputRef} /> : null}
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {projects.shown && !searching ? (
          <ProjectList
            projects={projects.list}
            activeId={active?.id ?? null}
            chatCount={projects.chatCount}
            onOpen={projects.onOpen}
            onEdit={projects.onEdit}
            onNew={projects.onNew}
          />
        ) : (
          <>
            {active && !searching ? (
              <ProjectHeader
                name={active.name}
                hasInstructions={Boolean(active.instructions)}
                onAllProjects={projects.onToggle}
                onEdit={() => projects.onEdit(active)}
                onNewChat={projects.onNewChatInProject}
              />
            ) : null}
            <ChatList
              label={active ? 'In this project' : showAllLabel(chats.showAll)}
              chats={chats.list}
              query={search.query.trim()}
              total={chats.total}
              activeId={chats.activeId}
              menuOpenId={chats.menuOpenId}
              showAll={chats.showAll}
              onToggleShowAll={chats.onToggleShowAll}
              collapsed={chats.collapsed}
              onToggleCollapsed={chats.onToggleCollapsed}
              onOpen={chats.onOpen}
              onMenu={chats.onMenu}
            />
          </>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <AccountMenu onNavigate={onNavigate} />
      </View>
    </View>
  );
}

const showAllLabel = (all: boolean) => (all ? 'All chats' : 'Recents');

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 0 },
  top: { gap: 2, paddingTop: 4 },
  nav: { gap: 2, marginTop: 2 },
  scroll: { flex: 1, minHeight: 0 },
  scrollContent: { paddingBottom: 12 },
  footer: { paddingTop: 4 },
});
