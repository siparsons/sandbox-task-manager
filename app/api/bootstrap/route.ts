import { incidents, people, teams } from "@/data/demo";
import { canView } from "@/domain/permissions";
import { requestContext, json, errorResponse } from "@/server/http";
import { listTasks, listContacts, listRuns } from "@/server/repository";

export async function GET(request: Request) {
  try {
    const { workspaceId, actor } = await requestContext(request);
    const [tasks, contacts, runs] = await Promise.all([
      listTasks(workspaceId),
      listContacts(workspaceId),
      listRuns(workspaceId),
    ]);
    const visibleIncidents = incidents.filter((incident) =>
      canView(actor, incident),
    );
    return json({
      viewer: actor,
      people,
      teams: teams.filter((team) => canView(actor, { teamId: team.id })),
      incidents: visibleIncidents,
      tasks: tasks.filter((task) => canView(actor, task)),
      contacts: contacts.filter((contact) =>
        visibleIncidents.some((incident) => incident.id === contact.incidentId),
      ),
      runs: runs.filter((run) =>
        visibleIncidents.some((incident) => incident.id === run.incidentId),
      ),
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
