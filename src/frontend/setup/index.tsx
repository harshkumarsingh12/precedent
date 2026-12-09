import React from "react";
import ForgeReconciler, { Heading, SectionMessage, Stack, Text } from "@forge/react";
import { SAMPLE_WORKSPACE_COPY } from "../shared/copy";

// Admin setup page: health checks, sample workspace, scope mapping, guard settings, usage (spec 0008).
const App = () => (
  <Stack space="space.200">
    <Heading size="medium">Precedent setup</Heading>
    <SectionMessage appearance="information">
      <Text>{SAMPLE_WORKSPACE_COPY.recoveryNote}</Text>
    </SectionMessage>
  </Stack>
);

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
