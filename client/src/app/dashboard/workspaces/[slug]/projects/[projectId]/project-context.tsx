"use client";

import { createContext, useContext, type ReactNode, type RefObject } from "react";
import type { getBoardSnapshot, PaginatedProjectMembers, Project } from "@/lib/api";

export type InitialBoard = {
  key: string;
  data: ReturnType<typeof getBoardSnapshot>;
};

const ProjectContext = createContext<{
  project: Project;
  initialBoard: RefObject<InitialBoard | null>;
  setTeam: (members: PaginatedProjectMembers) => void;
  updateProject: (project: Project) => void;
} | null>(null);

export function ProjectProvider({
  project,
  initialBoard,
  updateProject,
  setTeam,
  children,
}: {
  project: Project;
  initialBoard: RefObject<InitialBoard | null>;
  setTeam: (members: PaginatedProjectMembers) => void;
  updateProject: (project: Project) => void;
  children: ReactNode;
}) {
  return (
    <ProjectContext.Provider value={{ project, updateProject, setTeam, initialBoard }}>
      {children}
    </ProjectContext.Provider>
  );
}

export function useProjectContext() {
  const context = useContext(ProjectContext);
  if (!context)
    throw new Error("Project context must be used inside ProjectProvider.");
  return context;
}
