"use server"
import { currentUser } from "@/features/auth/actions";
import { db } from "@/lib/db"
import type { TemplateFolder } from "../libs/path-to-json.ts";
import { revalidatePath } from "next/cache";


// Toggle marked status for a problem
export const toggleStarMarked = async (playgroundId: string, isChecked: boolean) => {
    const user = await currentUser();
    const userId = user?.id;
  if (!userId) {
    throw new Error("User ID is required");
  }

  try {
    if (isChecked) {
      await db.starMark.create({
        data: {
          userId: userId!,
          playgroundId,
          isMarked: isChecked,
        },
      });
    } else {
      await db.starMark.delete({
        where: {
          userId_playgroundId: {
            userId,
            playgroundId: playgroundId,

          },
        },
      });
    }

    revalidatePath("/dashboard");
    return { success: true, isMarked: isChecked };
  } catch (error) {
    console.error("Error updating problem:", error);
    return { success: false, error: "Failed to update problem" };
  }
};

export const createPlayground = async (data:{
    title: string;
    template: "REACT" | "NEXTJS" | "EXPRESS" | "VUE" | "HONO" | "ANGULAR";
    description?: string;
  }): Promise<{ success: true; id: string } | { success: false; error: string }> => {
    const {template , title , description} = data;

    try {
        const user = await currentUser();
        if (!user?.id) {
            return { success: false, error: "You must be signed in to create a playground." };
        }

        const playground = await db.playground.create({
            data:{
                title:title,
                description:description,
                template:template,
                userId:user.id
            }
        })

        return { success: true, id: playground.id };
    } catch (error) {
        console.error("Error creating playground:", error);
        return {
            success: false,
            error: "Could not create playground. Check database connectivity and try again.",
        };
    }
}


export const getAllPlaygroundForUser = async ()=>{
    const user = await currentUser();
    try {
        const user  = await currentUser();
        // An undefined userId would remove the filter and match every playground
        if (!user?.id) return [];
        const playground = await db.playground.findMany({
            where:{
                userId:user?.id!
            },
            include:{
                user:true,
                Starmark:{
                    where:{
                        userId:user?.id!
                    },
                    select:{
                        isMarked:true
                    }
                }
            }
        })
      
        return playground;
    } catch (error) {
        console.log(error)
    }
}

export const getPlaygroundById = async (id:string)=>{
    try {
        const user = await currentUser();
        if (!user?.id) return null;

        const playground = await db.playground.findUnique({
            where:{id},
            select:{
              id:true,
              title:true,
              templateFiles:{
                select:{
                  content:true
                }
              }
            }
        })
        return playground;
    } catch (error) {
        console.log(error)
    }
}

export const SaveUpdatedCode = async (playgroundId: string, data: TemplateFolder) => {
  const user = await currentUser();
  if (!user?.id) return null;

  try {
    const ownedPlayground = await db.playground.findUnique({
      where: { id: playgroundId, userId: user.id },
      select: { id: true },
    });
    if (!ownedPlayground) return null;

    const updatedPlayground = await db.templateFile.upsert({
      where: {
        playgroundId, // now allowed since playgroundId is unique
      },
      update: {
        content: JSON.stringify(data),
      },
      create: {
        playgroundId,
        content: JSON.stringify(data),
      },
    });

    return updatedPlayground;
  } catch (error) {
    console.log("SaveUpdatedCode error:", error);
    return null;
  }
};

export const deleteProjectById = async (id:string)=>{
    try {
        const user = await currentUser();
        if (!user?.id) throw new Error("Unauthorized");

        await db.playground.delete({
            where:{id, userId:user.id}
        })
        revalidatePath("/dashboard")
    } catch (error) {
        console.log(error)
    }
}


export const editProjectById = async (id:string,data:{title:string , description:string})=>{
    try {
        const user = await currentUser();
        if (!user?.id) throw new Error("Unauthorized");

        await db.playground.update({
            where:{id, userId:user.id},
            data:{title:data.title, description:data.description}
        })
        revalidatePath("/dashboard")
    } catch (error) {
        console.log(error)
    }
}

export const duplicateProjectById = async (id: string) => {
    try {
        const user = await currentUser();
        if (!user?.id) throw new Error("Unauthorized");

        // Fetch the original playground data
        const originalPlayground = await db.playground.findUnique({
            where: { id, userId: user.id },
            include: {
                templateFiles: true, // Include related template files
            },
        });

        if (!originalPlayground) {
            throw new Error("Original playground not found");
        }

        // Create a new playground with the same data but a new ID
        const duplicatedPlayground = await db.playground.create({
            data: {
                title: `${originalPlayground.title} (Copy)`,
                description: originalPlayground.description,
                template: originalPlayground.template,
                userId: originalPlayground.userId,
                templateFiles: {
                  // @ts-ignore
                    create: originalPlayground.templateFiles.map((file) => ({
                        content: file.content,
                    })),
                },
            },
        });

        // Revalidate the dashboard path to reflect the changes
        revalidatePath("/dashboard");

        return duplicatedPlayground;
    } catch (error) {
        console.error("Error duplicating project:", error);
    }
};