import { Module } from "@nestjs/common";
import { UploadsModule } from "../uploads/uploads.module";
import { UnionDirectoryModule } from "../union-directory/union-directory.module";
import { AdminEmulationController } from "./admin-emulation.controller";
import { MeEmulationController } from "./me-emulation.controller";
import { EmulationService } from "./emulation.service";

@Module({
  imports: [UploadsModule, UnionDirectoryModule],
  controllers: [AdminEmulationController, MeEmulationController],
  providers: [EmulationService]
})
export class EmulationModule {}
