-- A team member can have a dashboard login (role "crew") that shows their roster.
ALTER TABLE "StaffMember" ADD COLUMN "userId" TEXT;
CREATE UNIQUE INDEX "StaffMember_userId_key" ON "StaffMember"("userId");
